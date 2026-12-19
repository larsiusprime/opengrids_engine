"""One parcel's grid (SPEC §6, step 4): find the subject in a model group, run the engine, and lay the grid out in
the rows the user grouped.

The app trusts what it's given (D15): every value is shown as the model has it, and every field the model adjusts is
in the grid. How the rows are grouped is the user's to say (G4); a default is suggested from the fields' names.

    <project>/data/grid/<group>.json    a model group's row groups: each its name (or which suggested group it is,
                                        named by the page), whether its fields are shown one by one or as one total,
                                        and its fields, in order

Names the page shows are its own (en.json): a suggested group is sent by its key, a field by its name.
"""

from __future__ import annotations

import re
import time
from typing import Any, Literal, cast

import pandas as pd

from oakshield import atomic, data
from oakshield.models import BaseModel

Suggested = Literal["house", "location", "other"]
# The suggestion's names before they were the page's to say: a grouping saved then is read as the suggestion's.
_OLD_NAMES: dict[str, Suggested] = {"House and lot": "house", "Location and surroundings": "location"}
# Fields about where a parcel is and what's around it, by name: the default for the location group. Everything else
# is about the house and lot.
_WHERE = re.compile(
    r"(^spatial_lag|^proximity|^dist(ance)?_to|^polar_|^lat|^lon|^x_|^y_|census|tract|block_group|^elevation|^slope"
    r"|^median_|population|neighborhood|district|market_area|zip|^geom_|_osm)"
)


# ---------- How the rows are grouped (G4) ----------


class FieldGroup(BaseModel):
    # The user's name for it; none for a suggested group the user hasn't renamed (the page names it by `key`).
    name: str | None = None
    # Which suggested group it is, if it is one.
    key: Suggested | None = None
    # True: one row per field, each with its value and adjustment. False: one row, the fields' adjustments summed,
    # that opens to show each.
    each: bool
    fields: list[str]


class GridSetup(BaseModel):
    groups: list[FieldGroup]


class GridSetupView(BaseModel):
    groups: list[FieldGroup]
    # Every field the model uses, by name, in the model's order.
    fields: list[str]
    # Whether the user has saved a grouping, or this is the suggestion.
    saved: bool


def _fields(project_id: str, group: str) -> list[str]:
    return list(data.dataset(project_id, group).fields)


def suggest(fields: list[str]) -> list[FieldGroup]:
    """The default grouping: the house and lot one by one, location and surroundings as one total."""
    where = [f for f in fields if _WHERE.search(f)]
    house = [f for f in fields if f not in where]
    return [
        FieldGroup(name=None, key="house", each=True, fields=house),
        FieldGroup(name=None, key="location", each=False, fields=where),
    ]


def _path(project_id: str, group: str):
    data.source_of(project_id, group)
    return data.group_dir(project_id, group).parent.parent / "grid" / f"{group}.json"


def _read(path) -> list[FieldGroup]:
    raw = atomic.read_utf8(path)
    groups = GridSetup.model_validate_json(raw).groups
    return [
        g.model_copy(update={"name": None, "key": _OLD_NAMES[g.name]}) if g.key is None and g.name in _OLD_NAMES else g
        for g in groups
    ]


def setup(project_id: str, group: str) -> GridSetupView:
    """A model group's grouping, kept in step with its model: a field the model no longer has is dropped, and one it
    has newly goes where the suggestion puts it."""
    fields = _fields(project_id, group)
    path = _path(project_id, group)
    if not path.is_file():
        return GridSetupView(groups=suggest(fields), fields=fields, saved=False)
    have = set(fields)
    groups = [g.model_copy(update={"fields": [f for f in g.fields if f in have]}) for g in _read(path)]
    placed = {f for g in groups for f in g.fields}
    for default in suggest([f for f in fields if f not in placed]):
        if not default.fields:
            continue
        same = next((g for g in groups if g.key == default.key), None)
        if same is not None:
            same.fields.extend(default.fields)
        else:
            groups.append(default)
    return GridSetupView(groups=groups, fields=fields, saved=True)


def save_setup(project_id: str, group: str, groups: list[FieldGroup]) -> GridSetupView:
    """Keep the user's grouping. Every field the model has is in exactly one group; each group has a name of its
    own or is a suggested one."""
    fields = _fields(project_id, group)
    have = set(fields)
    seen: set[str] = set()
    names: set[str] = set()
    tidy = []
    for g in groups:
        name = g.name.strip() if g.name is not None else None
        if not name and g.key is None:
            raise data.Problem("Every group needs a name.")
        who = name.lower() if name else f"[{g.key}]"
        if who in names:
            raise data.Problem(f"There are two groups named {name or g.key}.")
        names.add(who)
        for f in g.fields:
            if f not in have:
                raise data.Problem(f"The model has no field {f}.")
            if f in seen:
                raise data.Problem(f"{f} is in two groups.")
            seen.add(f)
        tidy.append(g.model_copy(update={"name": name or None}))
    left = [f for f in fields if f not in seen]
    if left:
        # Fields not placed go where the suggestion puts them, so none is ever lost from the grid.
        tidy = tidy + [d for d in suggest(left) if d.fields]
    path = _path(project_id, group)
    path.parent.mkdir(parents=True, exist_ok=True)
    atomic.save_text(path, GridSetup(groups=tidy).model_dump_json(indent=2))
    return setup(project_id, group)


def reset_setup(project_id: str, group: str) -> GridSetupView:
    _path(project_id, group).unlink(missing_ok=True)
    return setup(project_id, group)


# ---------- Finding a parcel (G2) ----------


class Match(BaseModel):
    key: str
    address: str | None
    value: float | None
    neighborhood: str | None


class Matches(BaseModel):
    matches: list[Match]
    # How many parcels match in all (only the first are listed).
    total: int


def _text(v: object) -> str | None:
    if v is None or (isinstance(v, float) and pd.isna(v)):
        return None
    return str(v)


def find(project_id: str, group: str, query: str, limit: int = 8) -> Matches:
    """The model group's parcels whose parcel ID or street address holds what's typed: a parcel ID that is exactly
    what's typed first, then IDs that start with it, then addresses that start with it, then the rest."""
    q = query.strip().upper()
    if not q:
        return Matches(matches=[], total=0)
    universe = data.dataset(project_id, group)._universe
    if universe is None:
        return Matches(matches=[], total=0)
    addresses = data._addresses(project_id) or {}
    keys = [str(k) for k in universe.index]
    matched: list[tuple[int, str, str, str | None]] = []
    words = q.split()
    for key in keys:
        mk = data.match_key(key)
        upper = key.upper()
        address = addresses.get(mk)
        a = address.upper() if address else ""
        if upper == q or mk == data.match_key(q):
            rank = 0
        elif upper.startswith(q) or mk.startswith(q):
            rank = 1
        elif a.startswith(q):
            rank = 2
        elif a and all(w in a for w in words):
            rank = 3
        elif q in upper:
            rank = 4
        else:
            continue
        matched.append((rank, a or upper, key, address))
    matched.sort()
    hood = "neighborhood" in universe.columns
    out = []
    for _, _, key, address in matched[:limit]:
        row = universe.loc[key]
        value = row.get("prediction")
        out.append(
            Match(
                key=key,
                address=address,
                value=None if value is None or pd.isna(value) else float(value),
                neighborhood=_text(row["neighborhood"]) if hood else None,
            )
        )
    return Matches(matches=out, total=len(matched))


# ---------- The grid (G3) ----------


class Parcel(BaseModel):
    key: str
    address: str | None
    photo: bool


class Comp(Parcel):
    sale_date: str | None
    sale_price: float | None
    sale_price_time_adj: float | None
    distance_miles: float | None
    total_adjustment: float
    adjusted_price: float


class Row(BaseModel):
    field: str
    subject: Any
    # One per comp, in the grid's order.
    values: list[Any]
    adjustments: list[float]


class Group(BaseModel):
    name: str | None
    key: Suggested | None
    each: bool
    rows: list[Row]
    # The group's adjustment for each comp: its rows summed.
    totals: list[float]


class Grid(BaseModel):
    subject: Parcel
    model_value: float | None
    neighborhood: str | None
    comps: list[Comp]
    groups: list[Group]
    # Sale prices adjusted for time (the project says so): the grid shows the adjustment and the adjusted price.
    time_adjusted: bool
    lowest: float | None
    highest: float | None
    took: float


def _num(v: object) -> float | None:
    if v is None:
        return None
    try:
        f = float(cast(Any, v))
    except (TypeError, ValueError):
        return None
    return None if pd.isna(f) else f


def _plain(v: object) -> Any:
    """A value as JSON can carry it: numbers and text as they are, a missing value as none."""
    if v is None:
        return None
    if isinstance(v, (bool, int, str)):
        return v
    if isinstance(v, float):
        return None if pd.isna(v) else v
    if hasattr(v, "item"):
        return _plain(cast(Any, v).item())
    if pd.isna(cast(Any, v)):
        return None
    return str(v)


def _day(v: object) -> str | None:
    if v is None or (isinstance(v, float) and pd.isna(v)):
        return None
    try:
        return pd.Timestamp(cast(Any, v)).date().isoformat()
    except (TypeError, ValueError):
        return str(v)


def grid(project_id: str, group: str, key: str) -> Grid:
    from opengrids import CompGridEngine

    t0 = time.perf_counter()
    ds = data.dataset(project_id, group)
    result = CompGridEngine(ds).grid(key)
    out = result.to_dict()
    addresses = data._addresses(project_id) or {}
    photos = set(data._photo_index(project_id))

    def parcel(k: object) -> tuple[str, str | None, bool]:
        mk = data.match_key(k)
        return str(k), addresses.get(mk), mk in photos

    s_key, s_address, s_photo = parcel(out["subject"]["id"])
    comps = []
    for c in out["comps"]:
        k, address, photo = parcel(c["id"])
        comps.append(
            Comp(
                key=k,
                address=address,
                photo=photo,
                sale_date=_day(c.get("sale_date")),
                sale_price=_num(c.get("sale_price")),
                sale_price_time_adj=_num(c.get("sale_price_time_adj")),
                distance_miles=_num(c.get("distance_miles")),
                total_adjustment=_num(c.get("total_adjustment")) or 0.0,
                adjusted_price=_num(c.get("adjusted_price")) or 0.0,
            )
        )
    adjusted = [n["name"] for n in out["adjustment_features"]]
    subject_features = out["subject"]["features"]

    def row(f: str) -> Row:
        return Row(
            field=f,
            subject=_plain(subject_features.get(f, {}).get("value")),
            values=[_plain(c["features"].get(f)) for c in out["comps"]],
            adjustments=[_num(c["adjustments"].get(f)) or 0.0 for c in out["comps"]],
        )

    groups = []
    placed: set[str] = set()
    for g in setup(project_id, group).groups:
        rows = [row(f) for f in g.fields if f in adjusted]
        placed.update(r.field for r in rows)
        if rows:
            totals = [sum(r.adjustments[i] for r in rows) for i in range(len(comps))]
            groups.append(Group(name=g.name, key=g.key, each=g.each, rows=rows, totals=totals))
    # A field the engine adjusts that no group has (it shouldn't happen): shown, never dropped.
    rest = [row(f) for f in adjusted if f not in placed]
    if rest:
        totals = [sum(r.adjustments[i] for r in rest) for i in range(len(comps))]
        groups.append(Group(name=None, key="other", each=True, rows=rest, totals=totals))

    universe = ds._universe
    hood = None
    if universe is not None and "neighborhood" in universe.columns and s_key in universe.index:
        hood = _text(universe.loc[s_key, "neighborhood"])
    prices = [c.adjusted_price for c in comps]
    return Grid(
        subject=Parcel(key=s_key, address=s_address, photo=s_photo),
        model_value=_num(result.subject_value),
        neighborhood=hood,
        comps=comps,
        groups=groups,
        time_adjusted=data.facts(project_id, group, addresses).time_adjusted,
        lowest=min(prices) if prices else None,
        highest=max(prices) if prices else None,
        took=round(time.perf_counter() - t0, 2),
    )
