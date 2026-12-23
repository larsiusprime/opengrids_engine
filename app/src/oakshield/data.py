"""A project's data: its model groups' models and their sales, the parcels' addresses, and their photos (SPEC D5,
D11, D12, step 3).

Each source is kept in its own folder in the project, so it can be replaced, removed and put back on its own::

    <project>/data/
        models/<group>/ for each model group, a snapshot of one model of an OpenAVMKit (or OAK box) run:
                        sales.parquet, contributions.parquet (one row per sale: the model's SHAP contributions in
                        dollars), universe.parquet (the group's parcels, with the model's prediction), and
                        contributions_universe.parquet when the run has it
        addresses/      addresses.parquet: a parcel key (`match`, see `match_key`) and its street address
        photos/         photos.json: a parcel key (`match`) and its photo's file name, in the folder the user chose
        removed-<kind>/ the last one removed, so Undo can put it back

The model is a snapshot, not a link: a grid argued over months says the same thing if the model is run again.
Photos are many and large, so they stay where they are and only their index is kept.
"""

from __future__ import annotations

import datetime as dt
import json
import re
import shutil
import threading
from collections.abc import Callable
from functools import lru_cache
from pathlib import Path
from typing import cast

import pandas as pd

from oakshield import atomic, projects, tables
from oakshield.models import BaseModel

DATA = "data"
IMAGES = (".jpg", ".jpeg", ".png", ".webp")
# Contribution columns that describe the decomposition, not a feature (as the engine's BOOKKEEPING_COLUMNS).
BOOKKEEPING = ("key", "key_sale", "base_value", "contribution_sum", "prediction", "check_delta")
# Models' names for Python's own messages; the page names them itself (en.json, models.names).
MODEL_LABELS = {
    "ensemble": "Ensemble",
    "lightgbm": "LightGBM",
    "xgboost": "XGBoost",
    "catboost": "CatBoost",
    "mra": "MRA",
    "multi_mra": "Multi-MRA",
    "gwr": "GWR",
    "kernel": "Kernel",
    "local_area": "Local area",
    "layered_comps": "Layered comps",
    "assessor": "Assessor's values",
}


class Problem(ValueError):
    """What's wrong with what the user chose, in words the screen shows (a 422)."""


class Stopped(Exception):
    """The user pressed Stop."""


# ---------- What the project keeps ----------


class ModelSource(BaseModel):
    folder: str
    name: str
    model_group: str
    group_label: str
    model: str
    sales: int
    parcels: int
    imported_at: dt.datetime
    # The project's own street-address column (OpenAVMKit's `address`, or one named like it), if it has one.
    address_column: str | None = None


class AddressSource(BaseModel):
    path: str
    filename: str
    key_column: str
    address_column: str
    rows: int
    imported_at: dt.datetime


class PhotoSource(BaseModel):
    folder: str
    name: str
    files: int
    imported_at: dt.datetime


class ProjectData(BaseModel):
    # One per model group, in the order they were chosen (D12).
    models: list[ModelSource] = []
    # Before a project could have several model groups: one model, in data/model. Moved by `load`.
    model: ModelSource | None = None
    addresses: AddressSource | None = None
    photos: PhotoSource | None = None
    removed_addresses: AddressSource | None = None
    removed_photos: PhotoSource | None = None
    # The user chose to go on without street addresses (F2): subjects are then found by parcel ID only.
    addresses_skipped: bool = False


def load(project_id: str) -> ProjectData:
    path = projects.project_dir(project_id) / DATA / "sources.json"
    if not path.is_file():
        return ProjectData()
    data = ProjectData.model_validate_json(atomic.read_utf8(path))
    if data.model is not None:
        data = _one_model_to_many(project_id, data)
    return data


def _one_model_to_many(project_id: str, data: ProjectData) -> ProjectData:
    """A project from before several model groups: its one model moves to data/models/<group>, and its grid rows
    with it."""
    with projects.lock(project_id):
        path = projects.project_dir(project_id) / DATA / "sources.json"
        data = ProjectData.model_validate_json(atomic.read_utf8(path))
        source = data.model
        if source is None:
            return data
        root = projects.project_dir(project_id) / DATA
        old = root / "model"
        if old.is_dir():
            (root / "models").mkdir(exist_ok=True)
            shutil.rmtree(root / "models" / source.model_group, ignore_errors=True)
            old.replace(root / "models" / source.model_group)
        rows = root / "grid.json"
        if rows.is_file():
            (root / "grid").mkdir(exist_ok=True)
            rows.replace(root / "grid" / f"{source.model_group}.json")
        data.models = [source, *(m for m in data.models if m.model_group != source.model_group)]
        data.model = None
        _save(project_id, data)
        return data


def group_dir(project_id: str, group: str) -> Path:
    """Where a model group's snapshot is kept."""
    return projects.project_dir(project_id) / DATA / "models" / group


def source_of(project_id: str, group: str) -> ModelSource:
    """The model brought in for a model group; a Problem if the project hasn't one."""
    found = next((m for m in load(project_id).models if m.model_group == group), None)
    if found is None:
        raise Problem(f"This project has no model for {group}.")
    return found


def _save(project_id: str, data: ProjectData) -> None:
    atomic.save_text(_dir(project_id) / "sources.json", data.model_dump_json(indent=2))


def _dir(project_id: str, kind: str | None = None) -> Path:
    path = projects.project_dir(project_id) / DATA
    if kind:
        path = path / kind
    path.mkdir(parents=True, exist_ok=True)
    return path


# ---------- Keys ----------


def match_key(key: object) -> str:
    """A parcel key as it's matched across files: trimmed, upper case, and a whole number without its leading zeros
    or a float's '.0' (the universe's '0030' is a parcel file's 30 or 30.0)."""
    text = str(key).strip().upper()
    if re.fullmatch(r"\d+(\.0+)?", text):
        text = text.split(".")[0].lstrip("0") or "0"
    return text


# ---------- Stop ----------

_stops: dict[str, threading.Event] = {}


def stop(project_id: str) -> None:
    """Stop what's being brought in for the project; what it was replacing stays."""
    _stops.setdefault(project_id, threading.Event()).set()


def _stopper(project_id: str) -> Callable[[], None]:
    event = _stops.setdefault(project_id, threading.Event())
    event.clear()

    def check() -> None:
        if event.is_set():
            raise Stopped

    return check


# ---------- The model: an OpenAVMKit or OAK box project ----------


class ModelChoice(BaseModel):
    id: str
    problem: str | None


class GroupChoice(BaseModel):
    id: str
    label: str
    parcels: int | None
    sales: int | None
    models: list[ModelChoice]
    suggested: str | None


class FolderInfo(BaseModel):
    folder: str
    name: str
    groups: list[GroupChoice]


def _root(folder: Path) -> Path:
    """The OpenAVMKit locality (or OAK box project) a folder is, or is inside: the one with out/models."""
    if not folder.is_dir():
        raise Problem(f"There's no folder at {folder}.")
    for candidate in [folder, *list(folder.parents)[:4]]:
        if (candidate / "out" / "models").is_dir():
            return candidate
    raise Problem(
        f"{folder.name} has no model results (out/models). Choose an OAK box project, or an OpenAVMKit locality, "
        "whose models have been run."
    )


def _settings(root: Path) -> dict:
    path = root / "in" / "settings.json"
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def _group_label(settings: dict, group: str) -> str:
    entry = settings.get("modeling", {}).get("model_groups", {}).get(group, {})
    name = entry.get("name") if isinstance(entry, dict) else None
    return str(name) if name else group.replace("_", " ").capitalize()


def _model_dir(root: Path, group: str, model: str) -> Path:
    return root / "out" / "models" / group / "main" / model


def _first(folder: Path, *names: str) -> Path | None:
    return next((folder / n for n in names if (folder / n).is_file()), None)


def _model_problem(path: Path) -> str | None:
    if not _first(path, "contributions_sales.csv", "contributions_sales.parquet"):
        return "No SHAP contributions for its sales."
    if not _first(path, "pred_universe.parquet", "pred_universe.csv"):
        return "No values for the parcel universe."
    return None


def _look(root: Path, name: str) -> Path | None:
    return _first(root / "out" / "look", f"{name}.parquet")


def _counts(root: Path) -> tuple[dict[str, int], dict[str, int]]:
    """Parcels and valid sales per model group, from the cleaned universe and sales; empty if they aren't there."""
    parcels: dict[str, int] = {}
    sales: dict[str, int] = {}
    universe = _look(root, "2-clean-universe")
    if universe:
        u = pd.read_parquet(universe, columns=["model_group"])
        parcels = {str(k): int(v) for k, v in u["model_group"].value_counts().items()}
    hydrated = _look(root, "2-clean-sales-hydrated")
    if hydrated:
        import pyarrow.parquet as pq

        cols = [c for c in ("model_group", "valid_sale") if c in pq.read_schema(hydrated).names]
        if "model_group" in cols:
            s = pd.read_parquet(hydrated, columns=cols)
            if "valid_sale" in s:
                s = s[s["valid_sale"].fillna(False).astype(bool)]
            sales = {str(k): int(v) for k, v in pd.Series(s["model_group"]).value_counts().items()}
    return parcels, sales


def inspect_folder(folder: Path) -> FolderInfo:
    """What an OpenAVMKit or OAK box project offers: its model groups, and in each the models a grid can use."""
    root = _root(folder)
    settings = _settings(root)
    parcels, sales = _counts(root)
    groups = []
    for group_dir in sorted(p for p in (root / "out" / "models").iterdir() if (p / "main").is_dir()):
        models = [
            ModelChoice(id=m.name, problem=_model_problem(m))
            for m in sorted(p for p in (group_dir / "main").iterdir() if p.is_dir())
        ]
        if not models:
            continue
        usable = [m.id for m in models if m.problem is None]
        groups.append(
            GroupChoice(
                id=group_dir.name,
                label=_group_label(settings, group_dir.name),
                parcels=parcels.get(group_dir.name),
                sales=sales.get(group_dir.name),
                models=models,
                suggested="ensemble" if "ensemble" in usable else (usable[0] if usable else None),
            )
        )
    if not groups:
        raise Problem(f"{root.name} has no model results yet. Run its models first.")
    return FolderInfo(folder=str(root), name=root.name, groups=groups)


def _read_any(path: Path, text: tuple[str, ...] = ("key", "key_sale")) -> pd.DataFrame:
    return tables.read(path, text=text)


def _features(root: Path, group: str, model: str, name: str) -> pd.DataFrame | None:
    """The model's own table of sales or of the parcel universe (every feature it was given), from its folder or,
    for one that has none (an ensemble), from another model's in the same group."""
    main = root / "out" / "models" / group / "main"
    for folder in [main / model, *sorted(p for p in main.iterdir() if p.is_dir() and p.name != model)]:
        path = _first(folder, f"{name}.parquet", f"{name}.csv")
        if path:
            return _read_any(path)
    return None


def _with_extras(frame: pd.DataFrame, extra: pd.DataFrame | None, on: str) -> pd.DataFrame:
    """The columns of `extra` that `frame` hasn't got (a neighborhood the model wasn't given), joined on `on`."""
    if extra is None or on not in extra.columns:
        return frame
    more = [c for c in extra.columns if c not in frame.columns]
    if not more:
        return frame
    extra = extra.drop_duplicates(subset=[on])
    return frame.merge(extra[[on, *more]], on=on, how="left")


def _write(frame: pd.DataFrame, path: Path) -> None:
    """Parquet; a column of mixed values (numbers and text) is kept as text, which Parquet can hold."""
    frame = frame.reset_index(drop=True)
    for column in frame.columns:
        if frame[column].dtype == object:
            frame[column] = frame[column].map(lambda v: None if v is None or v != v else str(v))
    frame.to_parquet(path, index=False)


class GroupModel(BaseModel):
    model_group: str
    model: str


class ChooseModels(BaseModel):
    folder: str
    # The model groups to bring in, each with its model; the project's others are taken off.
    groups: list[GroupModel]


def import_models(project_id: str, choice: ChooseModels) -> list[ModelSource]:
    """Take a snapshot of one model for each chosen model group into the project, replacing those before."""
    check = _stopper(project_id)
    root = _root(Path(choice.folder))
    if not choice.groups:
        raise Problem("Choose at least one model group.")
    if len({g.model_group for g in choice.groups}) < len(choice.groups):
        raise Problem("A model group is chosen twice.")
    for g in choice.groups:
        if not re.fullmatch(r"[A-Za-z0-9_.-]+", g.model_group) or g.model_group.startswith("."):
            raise Problem(f"{g.model_group} isn't a model group.")
        path = _model_dir(root, g.model_group, g.model)
        if not path.is_dir():
            raise Problem(f"{root.name} has no {g.model} model for {g.model_group}.")
        if problem := _model_problem(path):
            raise Problem(f"{MODEL_LABELS.get(g.model, g.model)} can't be used for grids: {problem}")

    look_sales = _look(root, "2-clean-sales-hydrated")
    look_universe = _look(root, "2-clean-universe")
    hydrated = _read_any(look_sales) if look_sales else None
    clean = _read_any(look_universe, ("key",)) if look_universe else None
    check()

    # Written beside the old ones, then swapped in, so a stop or a failure leaves the old ones whole.
    staging = _dir(project_id) / "models.new"
    shutil.rmtree(staging, ignore_errors=True)
    staging.mkdir()
    sources = []
    settings = _settings(root)
    for g in choice.groups:
        sources.append(_snapshot(root, settings, g, hydrated, clean, staging / g.model_group, check))
    check()
    target = _dir(project_id) / "models"
    old = _dir(project_id) / "models.old"
    shutil.rmtree(old, ignore_errors=True)
    if target.exists():
        target.replace(old)
    staging.replace(target)
    shutil.rmtree(old, ignore_errors=True)
    with projects.lock(project_id):
        data = load(project_id)
        data.models = sources
        _save(project_id, data)
    return sources


def _snapshot(
    root: Path,
    settings: dict,
    choice: GroupModel,
    hydrated: pd.DataFrame | None,
    clean: pd.DataFrame | None,
    target: Path,
    check: Callable[[], None],
) -> ModelSource:
    """One model group's snapshot, written to `target`."""
    path = _model_dir(root, choice.model_group, choice.model)
    contributions = _read_any(_first(path, "contributions_sales.parquet", "contributions_sales.csv"))  # type: ignore[arg-type]
    check()
    prediction = tables.read(_first(path, "pred_universe.parquet", "pred_universe.csv"), text=("key",))  # type: ignore[arg-type]
    prediction = cast(pd.DataFrame, prediction[["key", "prediction"]]).drop_duplicates("key")
    check()

    sales = _features(root, choice.model_group, choice.model, "sales")
    if sales is None:
        if hydrated is None:
            raise Problem(f"{root.name} has no table of its sales (out/look/2-clean-sales-hydrated.parquet).")
        sales = hydrated
    sales = _with_extras(sales, hydrated, "key_sale")
    sales = cast(pd.DataFrame, sales[sales["key_sale"].isin(list(set(contributions["key_sale"])))])
    check()

    universe = _features(root, choice.model_group, choice.model, "universe")
    if universe is None:
        if clean is None:
            raise Problem(f"{root.name} has no table of its parcels (out/look/2-clean-universe.parquet).")
        universe = clean
    universe = _with_extras(universe, clean, "key")
    if "model_group" in universe.columns:
        universe = universe[universe["model_group"].astype(str) == choice.model_group]
    universe = universe.drop(columns=["prediction"], errors="ignore").merge(prediction, on="key", how="left")
    check()

    contributions_universe = None
    if found := _first(path, "contributions_universe.parquet", "contributions_universe.csv"):
        contributions_universe = _read_any(found)
    if sales.empty:
        label = _group_label(settings, choice.model_group)
        raise Problem(f"None of {label}'s sales are in the sales table: they may come from different runs.")

    target.mkdir(parents=True)
    _write(sales, target / "sales.parquet")
    _write(contributions, target / "contributions.parquet")
    _write(universe, target / "universe.parquet")
    if contributions_universe is not None:
        _write(contributions_universe, target / "contributions_universe.parquet")
    return ModelSource(
        address_column=_project_address(universe),
        folder=str(root),
        name=root.name,
        model_group=choice.model_group,
        group_label=_group_label(settings, choice.model_group),
        model=choice.model,
        sales=len(sales),
        parcels=len(universe),
        imported_at=dt.datetime.now(dt.UTC),
    )


# ---------- Addresses: a parcel file ----------

_ADDRESS = re.compile(r"(situs|site|property|prop|location|loc|street|addr)", re.I)
_NOT_ADDRESS = re.compile(r"(mail|owner|city|state|zip|country|_num$|^st_|number)", re.I)
_KEYLIKE = re.compile(r"(key|parcel|pin|id|acct|account|map|ppn|apn|label)", re.I)


class TableInfo(BaseModel):
    path: str
    filename: str
    columns: list[str]
    rows: int
    key_column: str | None
    address_column: str | None
    key_matches: int | None


def _universe_keys(project_id: str) -> set[str]:
    """Every model group's parcels, by matching key."""
    keys: set[str] = set()
    for m in load(project_id).models:
        path = group_dir(project_id, m.model_group) / "universe.parquet"
        if path.is_file():
            keys.update(match_key(k) for k in pd.read_parquet(path, columns=["key"])["key"])
    return keys


def _address_score(name: str) -> int:
    if not _ADDRESS.search(name) or _NOT_ADDRESS.search(name):
        return 0
    return 3 if re.search(r"situs|property|location", name, re.I) else 1


def inspect_addresses(project_id: str, path: Path) -> TableInfo:
    """A parcel file's columns, with the key and address columns it most likely has: the key the one whose values
    are most of the project's parcel keys, the address by its name."""
    if not path.is_file():
        raise Problem(f"There's no file at {path}.")
    if tables.kind(path) is None:
        raise Problem(f"{path.name} isn't a table OAK Shield can read (CSV, Parquet or Excel).")
    names = tables.columns(path)
    frame = tables.read(path, names, text=names)
    keys = _universe_keys(project_id)
    key_column, key_matches = None, None
    if keys:
        best = 0
        for name in names:
            found = len(keys & {match_key(v) for v in frame[name].dropna().head(200_000)})
            if found > best:
                key_column, best = name, found
        key_matches = best if key_column else 0
        if best < 0.2 * len(keys):
            key_column = None
    if key_column is None:
        key_column = next((n for n in names if _KEYLIKE.search(n)), None)
    scored = sorted(((_address_score(n), -i, n) for i, n in enumerate(names)), reverse=True)
    address_column = scored[0][2] if scored and scored[0][0] > 0 else None
    return TableInfo(
        path=str(path),
        filename=path.name,
        columns=names,
        rows=len(frame),
        key_column=key_column,
        address_column=address_column,
        key_matches=key_matches,
    )


class ChooseAddresses(BaseModel):
    path: str
    key_column: str
    address_column: str


def import_addresses(project_id: str, choice: ChooseAddresses) -> AddressSource:
    path = Path(choice.path)
    if not path.is_file():
        raise Problem(f"There's no file at {path}.")
    names = tables.columns(path)
    for column in (choice.key_column, choice.address_column):
        if column not in names:
            raise Problem(f"{path.name} has no column {column}.")
    frame = tables.read(path, [choice.key_column, choice.address_column], text=[choice.key_column])
    out = pd.DataFrame(
        {
            "match": frame[choice.key_column].map(match_key, na_action="ignore"),
            "address": frame[choice.address_column].map(_address, na_action="ignore"),
        }
    ).dropna()
    out = cast(pd.DataFrame, out[out["address"] != ""]).drop_duplicates("match", keep="first")
    target = _dir(project_id, "addresses")
    _write(out, target / "addresses.parquet")
    source = AddressSource(
        path=str(path),
        filename=path.name,
        key_column=choice.key_column,
        address_column=choice.address_column,
        rows=len(frame),
        imported_at=dt.datetime.now(dt.UTC),
    )
    with projects.lock(project_id):
        data = load(project_id)
        data.addresses = source
        _save(project_id, data)
    return source


def _address(value: object) -> str:
    """An address as it's shown: one line, single spaces."""
    return " ".join(str(value).split())


def _project_address(universe: pd.DataFrame) -> str | None:
    """The project's own street-address column: OpenAVMKit's `address`, else the column named most like one whose
    values read like a street address (a number and a name), filled for at least half the parcels."""
    names = (["address"] if "address" in universe.columns else []) + sorted(
        (c for c in universe.columns if c != "address" and _address_score(str(c)) > 0),
        key=lambda c: -_address_score(str(c)),
    )
    for name in names:
        values = universe[name].dropna().astype(str).str.strip()
        values = values[values != ""]
        if len(values) < 0.5 * max(len(universe), 1):
            continue
        sample = values.head(500)
        if sample.str.contains(r"\d", regex=True).mean() > 0.5 and sample.str.contains(r"[A-Za-z]{2}").mean() > 0.5:
            return str(name)
    return None


def _addresses(project_id: str) -> dict[str, str] | None:
    """Every parcel's street address by its matching key: from the address file if there is one, else from the
    project's own column; None if neither."""
    data = load(project_id)
    if data.addresses is not None:
        frame = pd.read_parquet(_dir(project_id, "addresses") / "addresses.parquet")
        return dict(zip(frame["match"], frame["address"], strict=True))
    found: dict[str, str] | None = None
    for m in data.models:
        if m.address_column is None:
            continue
        path = group_dir(project_id, m.model_group) / "universe.parquet"
        universe = pd.read_parquet(path, columns=["key", m.address_column]).dropna()
        found = found or {}
        for k, v in zip(universe["key"], universe[m.address_column], strict=True):
            if str(v).strip():
                found[match_key(k)] = _address(v)
    return found


def skip_addresses(project_id: str, skip: bool) -> None:
    with projects.lock(project_id):
        data = load(project_id)
        data.addresses_skipped = skip
        _save(project_id, data)


class Missing(BaseModel):
    count: int
    keys: list[str]


def missing_addresses(project_id: str, limit: int = 500) -> Missing:
    """The model groups' parcels with no street address: how many, and the first of them by key."""
    found = _addresses(project_id) or {}
    keys: set[str] = set()
    for m in load(project_id).models:
        path = group_dir(project_id, m.model_group) / "universe.parquet"
        if path.is_file():
            keys.update(pd.read_parquet(path, columns=["key"])["key"].astype(str))
    missing = sorted(k for k in keys if match_key(k) not in found)
    return Missing(count=len(missing), keys=missing[:limit])


# ---------- Photos: a folder of <key>.jpg ----------


def set_photos(project_id: str, folder: Path) -> PhotoSource:
    """Index a folder of photos named by parcel key (0030.jpg, 30.jpg). They stay where they are."""
    if not folder.is_dir():
        raise Problem(f"There's no folder at {folder}.")
    index: dict[str, str] = {}
    files = 0
    for f in sorted(folder.iterdir()):
        if f.suffix.lower() in IMAGES and f.is_file():
            files += 1
            index.setdefault(match_key(f.stem), f.name)
    if not files:
        raise Problem(f"{folder.name} has no photos (JPEG, PNG or WebP files named by parcel key).")
    atomic.save_text(_dir(project_id, "photos") / "photos.json", json.dumps(index, ensure_ascii=False))
    source = PhotoSource(folder=str(folder), name=folder.name, files=files, imported_at=dt.datetime.now(dt.UTC))
    with projects.lock(project_id):
        data = load(project_id)
        data.photos = source
        _save(project_id, data)
    return source


def photo(project_id: str, key: str) -> Path | None:
    """The parcel's photo, if the project has one."""
    data = load(project_id)
    if data.photos is None:
        return None
    name = _photo_index(project_id).get(match_key(key))
    if name is None:
        return None
    path = Path(data.photos.folder) / name
    return path if path.is_file() else None


def _photo_index(project_id: str) -> dict[str, str]:
    path = _dir(project_id, "photos") / "photos.json"
    return json.loads(atomic.read_utf8(path)) if path.is_file() else {}


# ---------- Remove and put back ----------

KINDS = ("addresses", "photos")


def remove(project_id: str, kind: str) -> None:
    """Take a source off the project; `restore` puts the last one back."""
    with projects.lock(project_id):
        data = load(project_id)
        current = getattr(data, kind)
        if current is None:
            return
        removed = _dir(project_id) / f"removed-{kind}"
        shutil.rmtree(removed, ignore_errors=True)
        live = _dir(project_id) / kind
        live.replace(removed)
        setattr(data, f"removed_{kind}", current)
        setattr(data, kind, None)
        _save(project_id, data)


def restore(project_id: str, kind: str) -> None:
    with projects.lock(project_id):
        data = load(project_id)
        removed_record = getattr(data, f"removed_{kind}")
        removed = _dir(project_id) / f"removed-{kind}"
        if removed_record is None or not removed.is_dir():
            raise Problem("There's nothing to put back.")
        live = projects.project_dir(project_id) / DATA / kind
        shutil.rmtree(live, ignore_errors=True)
        removed.replace(live)
        setattr(data, kind, removed_record)
        setattr(data, f"removed_{kind}", None)
        _save(project_id, data)


# ---------- What the project has, and whether grids can be built ----------


class Coverage(BaseModel):
    parcels: int
    sales: int


class Issue(BaseModel):
    severity: str
    field: str | None
    message: str
    fix: str | None


class Readiness(BaseModel):
    errors: int
    warnings: int
    issues: list[Issue]
    fields: int
    took: float


class GroupSummary(BaseModel):
    """One model group: its model, what it brought, and whether grids can be made from it."""

    model: ModelSource
    facts: ModelFacts
    with_address: Coverage | None
    with_photo: Coverage | None
    readiness: Readiness


class DataSummary(BaseModel):
    addresses_skipped: bool
    groups: list[GroupSummary]
    addresses: AddressSource | None
    photos: PhotoSource | None
    removed: list[str]


class Characteristic(BaseModel):
    name: str
    filled: int


class ModelFacts(BaseModel):
    """What the model brought, step by step, as the Data wizard says it (F2, and the OAK box sales and time)."""

    parcels: int
    address_sample: str | None
    location: int | None
    neighborhoods: int | None
    neighborhood: int | None
    assessed: int | None
    characteristics: list[Characteristic]
    sales: int
    first_sale: dt.date | None
    last_sale: dt.date | None
    lowest_price: float | None
    highest_price: float | None
    time_adjusted: bool
    time_median_pct: float | None
    older_more: bool | None


def facts(project_id: str, group: str, found: dict[str, str] | None = None) -> ModelFacts:
    folder = group_dir(project_id, group)
    stamp = (folder / "sales.parquet").stat().st_mtime_ns
    found = found if found is not None else _addresses(project_id)
    sample = next(iter(found.values()), None) if found else None
    return _facts(str(folder), stamp).model_copy(update={"address_sample": sample})


def _series(frame: pd.DataFrame, column: str, dates: bool = False) -> pd.Series | None:
    """A column as numbers (or dates), unreadable values blank; None if the frame hasn't got it."""
    if column not in frame.columns:
        return None
    values = cast(pd.Series, frame[column])
    return cast(pd.Series, pd.to_datetime(values, errors="coerce") if dates else pd.to_numeric(values, errors="coerce"))


def _count(frame: pd.DataFrame, *columns: str) -> int | None:
    if not all(c in frame.columns for c in columns):
        return None
    filled = cast(pd.Series, frame[list(columns)].notna().all(axis=1))
    return int(filled.sum())


@lru_cache(maxsize=16)
def _facts(folder: str, _stamp: int) -> ModelFacts:
    path = Path(folder)
    universe = pd.read_parquet(path / "universe.parquet")
    sales = pd.read_parquet(path / "sales.parquet")
    contributions = pd.read_parquet(path / "contributions.parquet")
    features = [c for c in contributions.columns if c not in BOOKKEEPING]
    characteristics = [Characteristic(name=f, filled=_count(universe, f) or 0) for f in features]
    hoods = cast(pd.Series, universe["neighborhood"]) if "neighborhood" in universe.columns else None
    neighborhoods = int(hoods.nunique()) if hoods is not None else None
    dates = _series(sales, "sale_date", dates=True)
    prices = _series(sales, "sale_price")
    adjusted_prices = _series(sales, "sale_price_time_adj")
    median_pct = older_more = None
    if adjusted_prices is not None and prices is not None:
        ratio = cast(pd.Series, adjusted_prices / prices.where(prices > 0))
        if ratio.notna().any():
            median_pct = round(float((float(ratio.median()) - 1) * 100), 1)
        if dates is not None and int(ratio.notna().sum()) > 2:
            days = cast(pd.Series, (dates - dates.min()).dt.days.astype(float))
            older_more = bool(float(ratio.corr(days)) < 0)
    have_dates = dates is not None and bool(dates.notna().any())
    have_prices = prices is not None and bool(prices.notna().any())
    return ModelFacts(
        parcels=len(universe),
        address_sample=None,
        location=_count(universe, "latitude", "longitude"),
        neighborhoods=neighborhoods,
        neighborhood=_count(universe, "neighborhood"),
        assessed=_count(universe, "assr_market_value"),
        characteristics=characteristics,
        sales=len(sales),
        first_sale=cast(pd.Timestamp, dates.min()).date() if have_dates and dates is not None else None,
        last_sale=cast(pd.Timestamp, dates.max()).date() if have_dates and dates is not None else None,
        lowest_price=float(prices.min()) if have_prices and prices is not None else None,
        highest_price=float(prices.max()) if have_prices and prices is not None else None,
        time_adjusted=adjusted_prices is not None,
        time_median_pct=median_pct,
        older_more=older_more,
    )


def _keys(project_id: str, group: str) -> tuple[pd.Series, pd.Series]:
    folder = group_dir(project_id, group)
    universe = pd.read_parquet(folder / "universe.parquet", columns=["key"])["key"].map(match_key)
    sales = pd.read_parquet(folder / "sales.parquet", columns=["key"])["key"].map(match_key)
    return cast(pd.Series, universe), cast(pd.Series, sales)


def summary(project_id: str) -> DataSummary:
    data = load(project_id)
    found = _addresses(project_id) if data.models else None
    photos = set(_photo_index(project_id)) if data.photos is not None else None
    groups = []
    for m in data.models:
        parcels, sales = _keys(project_id, m.model_group)

        def cover(have: set[str], parcels: pd.Series = parcels, sales: pd.Series = sales) -> Coverage:
            return Coverage(parcels=int(parcels.isin(have).sum()), sales=int(sales.isin(have).sum()))

        groups.append(
            GroupSummary(
                model=m,
                facts=facts(project_id, m.model_group, found),
                with_address=cover(set(found)) if found is not None else None,
                with_photo=cover(photos) if photos is not None else None,
                readiness=readiness(project_id, m.model_group),
            )
        )
    return DataSummary(
        addresses_skipped=data.addresses_skipped,
        groups=groups,
        addresses=data.addresses,
        photos=data.photos,
        removed=[k for k in KINDS if getattr(data, f"removed_{k}") is not None],
    )


# ---------- The engine's dataset ----------

# Fields' names for the engine's own output; the page names them itself (en.json, fields.names).
FIELD_LABELS = {
    "bldg_area_finished_sqft": "Living area (sq ft)",
    "bldg_area_footprint_sqft": "Footprint (sq ft)",
    "land_area_sqft": "Land area (sq ft)",
    "bldg_age_years": "Age (years)",
    "bldg_effective_age_years": "Effective age (years)",
    "bldg_quality_num": "Quality",
    "bldg_condition_num": "Condition",
    "bldg_rooms_bath_full": "Full baths",
    "bldg_rooms_bath_half": "Half baths",
    "bldg_rooms_bed": "Bedrooms",
    "bldg_stories": "Stories",
    "bldg_type": "Building type",
    "bldg_height_ft": "Height (ft)",
    "land_class": "Land class",
    "neighborhood": "Neighborhood",
    "census_tract": "Census tract",
    "census_block_group": "Census block group",
}
# Columns that aren't facts about a property (the sale itself, ids, values, where it is as coordinates, the model's
# own output): never offered as a field to add to a grid.
_NOT_A_FIELD = re.compile(
    r"(^sale_|^valid_|^vacant_sale|_src$|_id$|^key|^ss_id$|^deed|^assr_|^vset|_value$|^latitude|^longitude|_norm$"
    r"|^geometry$|^model_group$|^is_vacant$|^spatial_lag_sale_price|^prediction|_delta_)"
)
# Codes, not measurements: adjusted by value (a variant's rate), never by a slope.
_CODE = re.compile(r"(census|tract|block_group|_id$|^id_|zip|zoning|_class$|_type$|neighborhood|district|market_area)")
SPATIAL = ("neighborhood", "census_tract")


def _varies(column: pd.Series) -> bool:
    """Whether a column tells sales apart: more than one value and, for a number, more than a rounding error's
    spread (a column at 387.4 on every sale, give or take 0.01, adjusts nothing)."""
    if column.nunique(dropna=True) < 2:
        return False
    if pd.api.types.is_numeric_dtype(column) and not pd.api.types.is_bool_dtype(column):
        mean = abs(float(column.mean()))
        return float(column.std()) > 1e-4 * max(mean, 1.0)
    return True


def addable(ds) -> list[str]:  # ds: opengrids.Dataset
    """The fields a grid can be asked to adjust for that the model doesn't use (fitted to the sales: FWL)."""
    modeled = set(ds.modeled_features)
    return [f for f in ds.fields if f not in modeled]


def field_label(name: str) -> str:
    return FIELD_LABELS.get(name) or name.replace("_", " ").capitalize()


def dataset(project_id: str, group: str):  # -> opengrids.Dataset
    """The engine's dataset for a model group's model, with the fields' directions from its rules (rules.py), kept
    while neither changes."""
    from oakshield import rules

    source_of(project_id, group)
    folder = group_dir(project_id, group)
    sales = folder / "sales.parquet"
    if not sales.is_file():
        raise Problem("Bring in a model first.")
    stamp = sales.stat().st_mtime_ns
    ways = rules.directions(project_id, group)
    if not ways:
        return _dataset(str(folder), stamp)
    return _directed(str(folder), stamp, tuple(sorted(ways.items())))


@lru_cache(maxsize=16)
def _directed(folder: str, stamp: int, ways: tuple[tuple[str, str], ...]):
    """The dataset with each field's direction (rules.FieldRule) as the engine's expected impact: an adjustment going
    the other way is shown as $0."""
    import dataclasses

    from opengrids import Dataset

    base = _dataset(folder, stamp)
    impact = {"up": "positive", "down": "negative"}
    fields = dict(base.fields)
    for name, way in ways:
        if name in fields:
            fields[name] = dataclasses.replace(fields[name], impact=impact[way])
    return Dataset(base.sales, base.contributions, base._universe, fields=fields, spatial_ladder=base.spatial_ladder)


@lru_cache(maxsize=16)
def _dataset(folder: str, _stamp: int):
    from opengrids import Dataset, FieldMeta, SpatialLevel
    from opengrids._util import is_text

    path = Path(folder)
    sales = pd.read_parquet(path / "sales.parquet")
    contributions = pd.read_parquet(path / "contributions.parquet")
    universe = pd.read_parquet(path / "universe.parquet")
    features = [c for c in contributions.columns if c not in BOOKKEEPING]
    # Facts the model doesn't use, that a grid can be asked to adjust for (fitted to the sales, FWL): in both the sales
    # and the parcels, and varying among the sales.
    extra = [
        c
        for c in sales.columns
        if c not in features
        and c not in BOOKKEEPING
        and c in universe.columns
        and not _NOT_A_FIELD.search(c)
        and _varies(sales[c])
    ]
    fields = {}
    for name in [*features, *extra]:
        column = cast(pd.Series, sales[name]) if name in sales.columns else None
        coded = bool(_CODE.search(name)) or (column is not None and (is_text(column) or column.dtype == bool))
        fields[name] = FieldMeta(label=field_label(name), is_categorical=coded)
    ladder = [SpatialLevel(f) for f in SPATIAL if f in sales.columns and f in universe.columns]
    return Dataset(sales, contributions, universe, fields=fields, spatial_ladder=ladder)


def readiness(project_id: str, group: str) -> Readiness:
    """The engine's own check of a model group's data, as it'll build grids from it."""
    folder = group_dir(project_id, group)
    return _readiness(str(folder), (folder / "sales.parquet").stat().st_mtime_ns)


@lru_cache(maxsize=16)
def _readiness(folder: str, stamp: int) -> Readiness:
    import time

    from opengrids import CompGridEngine

    t0 = time.perf_counter()
    report = CompGridEngine(_dataset(folder, stamp)).check()
    issues = [
        Issue(severity=i.severity, field=i.field, message=i.message, fix=i.fix)
        for i in report.issues
        if i.severity in ("error", "warning")
    ]
    return Readiness(
        errors=len(report.errors),
        warnings=len(report.warnings),
        issues=issues,
        fields=len(_dataset(folder, stamp).fields),
        took=round(time.perf_counter() - t0, 2),
    )
