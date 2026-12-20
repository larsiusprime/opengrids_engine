"""A model group's rules (SPEC D21): which sales are comps, how far the search widens, how many comps a grid shows and
how they're ranked, and, field by field, which way an adjustment may go and any fixed rate. The analyst sets them in
Setup; every grid in the group follows them. A defender changes which comps a grid shows (prep.py), never these.

    <project>/data/rules/<group>.json    the group's comp rules (none: the defaults below) and its field rules

"Widen to" is a limit: while fewer sales than the search wants qualify, the bottom rule is loosened a step at a time
up to its limit (and dropped, for an area widening to anywhere), then the rule above it, and so on. A rule whose limit
is where it starts is held as it is. The analyst sets the order (`CompRules.order`): the top rule is held longest.
"""

from __future__ import annotations

from typing import Any, Literal

import pandas as pd

from oakshield import atomic, data
from oakshield.models import BaseModel

Unit = Literal["pct", "units", "same"]
Rank = Literal["smallest_adj", "closest_price"]
Direction = Literal["up", "down"]


class Band(BaseModel):
    """A rule on one field: a comp's value within `start` of the subject's (a percent, or in the field's units), or
    the same as the subject's."""

    field: str
    unit: Unit
    start: float = 0
    # How far it may widen to; at or below start, it's held.
    widen: float = 0


class Area(BaseModel):
    # The spatial level comps must share with the subject, the finest first; none: no such rule.
    start: str | None
    # The widest level it may widen to; "any": past the last level, the rule is dropped.
    widen: str | None


class Advanced(BaseModel):
    # How many ranked sales are kept behind the grid, to swap a comp from.
    reserve: int = 25
    # Prefer one comp above the model's value and one below.
    bracketed: bool = False
    # Widen until there are this many sales for each thing the model adjusts, as well as "widen below".
    per_field: int = 2
    # Shrink the model's rate for a field it doesn't use by how alike it is to the fields it does (the engine's
    # default; see the engine's README, "Known limitations").
    shrink: bool = True


class CompRules(BaseModel):
    area: Area
    # Miles from the subject, and how far it may widen.
    distance: Band | None
    bands: list[Band]
    widen_below: int = 10
    comps: int = 4
    rank: Rank = "smallest_adj"
    # Leave out a comp adjusted by more than this percent of its price; none: no cap.
    cap: float | None = None
    advanced: Advanced = Advanced()
    # The rules top to bottom, by id: "area", "distance", or a band's field. The bottom one widens first. Missing ids
    # take their place after these, in that same order; unknown ones are ignored.
    order: list[str] = []


def ordered(rules: CompRules) -> list[str]:
    """Every rule's id, top to bottom: `order` as saved, then any it leaves out."""
    ids = ["area", "distance", *(b.field for b in rules.bands)]
    kept = [i for i in dict.fromkeys(rules.order) if i in ids]
    return kept + [i for i in ids if i not in kept]


def _tidy(rules: CompRules) -> CompRules:
    return rules.model_copy(update={"order": ordered(rules)})


class FieldRule(BaseModel):
    # An adjustment may only add value for more of it (up), or only take away (down); none: either.
    direction: Direction | None = None
    # A fixed rate in dollars per unit, in place of the model's.
    rate: float | None = None


class Saved(BaseModel):
    comps: CompRules | None = None
    fields: dict[str, FieldRule] = {}


class RulesView(BaseModel):
    rules: CompRules
    # Whether these are the user's, or the defaults.
    saved: bool
    # The spatial levels the data has, finest first.
    levels: list[str]
    # Fields a rule can be on: in both the sales and the parcels.
    fields: list[str]
    # Fields that are counted, so a band in percent or units makes sense; the rest can only be "the same".
    numeric: list[str]


class FieldRulesView(BaseModel):
    fields: dict[str, FieldRule]
    # The fields the model adjusts that are numbers: the ones a direction and a fixed rate apply to.
    numeric: list[str]


def _path(project_id: str, group: str):
    data.source_of(project_id, group)
    return data.group_dir(project_id, group).parent.parent / "rules" / f"{group}.json"


def _read(project_id: str, group: str) -> Saved:
    path = _path(project_id, group)
    if not path.is_file():
        return Saved()
    return Saved.model_validate_json(atomic.read_utf8(path))


def _write(project_id: str, group: str, saved: Saved) -> None:
    path = _path(project_id, group)
    path.parent.mkdir(parents=True, exist_ok=True)
    atomic.save_text(path, saved.model_dump_json(indent=2))


def stamp(project_id: str, group: str) -> int:
    """Changes whenever the rules do: part of what a model group's engine is kept by."""
    path = _path(project_id, group)
    return path.stat().st_mtime_ns if path.is_file() else 0


def directions(project_id: str, group: str) -> dict[str, Direction]:
    return {f: r.direction for f, r in _read(project_id, group).fields.items() if r.direction}


# ---------- Defaults: the engine's own, said as rules ----------

_DEFAULT_BANDS: tuple[tuple[str, Unit, float], ...] = (
    ("bldg_area_finished_sqft", "pct", 20.0),
    ("bldg_year_built", "units", 5.0),
)


def default(levels: list[str], fields: list[str]) -> CompRules:
    """The engine's default search, as it would run: the finest level, widening to anywhere; a mile, widening by four;
    living area within 20% and year built within 5 years, each widening to double. Bands on fields the data hasn't
    are left out."""
    return CompRules(
        area=Area(start=levels[0], widen="any") if levels else Area(start=None, widen=None),
        distance=Band(field="distance", unit="units", start=1.0, widen=5.0),
        bands=[Band(field=f, unit=u, start=v, widen=2 * v) for f, u, v in _DEFAULT_BANDS if f in fields],
    )


def _columns(project_id: str, group: str) -> tuple[list[str], list[str], list[str]]:
    ds = data.dataset(project_id, group)
    universe = ds._universe
    levels = [lvl.field for lvl in ds.spatial_ladder]
    both = [c for c in ds.sales.columns if universe is not None and c in universe.columns]
    skip = {ds.key, "key_sale", ds.lat_field, ds.lng_field, *levels, *data.BOOKKEEPING}
    fields = [c for c in both if c not in skip and not str(c).startswith("sale_")]
    numeric = [c for c in fields if pd.api.types.is_numeric_dtype(ds.sales[c].dtype) and ds.sales[c].dtype != bool]
    return levels, fields, numeric


def view(project_id: str, group: str) -> RulesView:
    levels, fields, numeric = _columns(project_id, group)
    saved = _read(project_id, group).comps
    return RulesView(
        rules=_tidy(saved or default(levels, fields)),
        saved=saved is not None,
        levels=levels,
        fields=fields,
        numeric=numeric,
    )


def save(project_id: str, group: str, rules: CompRules) -> RulesView:
    levels, fields, numeric = _columns(project_id, group)
    if rules.area.start is not None and rules.area.start not in levels:
        raise data.Problem(f"There's no area {rules.area.start} in the data.")
    if rules.area.start is not None and rules.area.widen not in (*levels, "any"):
        raise data.Problem("Say how far the area may widen.")
    seen: set[str] = set()
    for b in rules.bands:
        if b.field not in fields:
            raise data.Problem(f"There's no field {b.field} in both the sales and the parcels.")
        if b.field in seen:
            raise data.Problem(f"There are two rules on {b.field}.")
        seen.add(b.field)
        if b.unit != "same" and b.field not in numeric:
            raise data.Problem(f"{b.field} isn't a number: a comp can only be the same as the subject.")
        if b.start < 0 or b.widen < 0:
            raise data.Problem("A rule can't be less than 0.")
    if rules.comps < 1 or rules.widen_below < 0 or rules.advanced.reserve < rules.comps:
        raise data.Problem("Show at least 1 comp, and keep at least as many sales behind the grid as it shows.")
    saved = _read(project_id, group)
    _write(project_id, group, saved.model_copy(update={"comps": _tidy(rules)}))
    return view(project_id, group)


def reset(project_id: str, group: str) -> RulesView:
    saved = _read(project_id, group)
    _write(project_id, group, saved.model_copy(update={"comps": None}))
    return view(project_id, group)


def field_rules(project_id: str, group: str) -> FieldRulesView:
    ds = data.dataset(project_id, group)
    numeric = [f for f in ds.fields if not ds.is_categorical(f)]
    return FieldRulesView(fields=_read(project_id, group).fields, numeric=numeric)


def save_field_rules(project_id: str, group: str, fields: dict[str, FieldRule]) -> FieldRulesView:
    numeric = set(field_rules(project_id, group).numeric)
    for f in fields:
        if f not in numeric:
            raise data.Problem(f"{f} isn't a number the model adjusts.")
    tidy = {f: r for f, r in fields.items() if r.direction or r.rate is not None}
    saved = _read(project_id, group)
    _write(project_id, group, saved.model_copy(update={"fields": tidy}))
    return field_rules(project_id, group)


# ---------- The engine's config ----------


def _relax(start: float, widen: float, key: str, step: float | None = None) -> dict[str, Any]:
    if widen <= start:
        return {"behavior": "hold"}
    extra = widen - start
    return {
        "behavior": "relax",
        "step": {key: step if step is not None else max(extra / 4, 0.01)},
        "max_relax": {key: extra},
    }


def config(project_id: str, group: str) -> dict[str, Any]:
    """The group's rules as the engine's config: the comp rules (or the defaults) and the fixed rates."""
    saved = _read(project_id, group)
    levels, fields, _ = _columns(project_id, group)
    r = saved.comps or default(levels, fields)
    by_id: dict[str, dict[str, Any]] = {}
    if r.area.start is not None and levels:
        if r.area.widen == "any":
            behavior = "relax_and_drop"
        elif r.area.widen is not None and r.area.widen != r.area.start:
            behavior = "relax"
        else:
            behavior = "hold"
        by_id["area"] = {"id": "area", "kind": "spatial", "params": {}, "peel": {"behavior": behavior}}
    if r.distance is not None:
        d = r.distance
        by_id["distance"] = {
            "id": "distance",
            "kind": "geo_radius",
            "params": {"radius": d.start},
            "peel": _relax(d.start, d.widen, "units", 0.5),
        }
    for b in r.bands:
        if b.field not in fields:
            continue
        if b.unit == "same":
            by_id[b.field] = {
                "id": b.field,
                "kind": "relative",
                "field": b.field,
                "params": {"type": "exact"},
                "peel": {"behavior": "hold"},
            }
        else:
            by_id[b.field] = {
                "id": b.field,
                "kind": "relative",
                "field": b.field,
                "params": {"type": b.unit, "value": b.start},
                "peel": _relax(b.start, b.widen, b.unit),
            }
    a = r.advanced
    # The engine widens from the bottom of its list up, as the dialog shows them.
    filters = [by_id[i] for i in ordered(r) if i in by_id]
    return {
        "filters": filters,
        "peel_policy": {"enabled": True, "min_comps": r.widen_below, "min_comps_per_param": a.per_field},
        "ranking": {"method": r.rank, "prefer_bracketed": a.bracketed},
        "grid": {"size": r.comps, "pool_size": a.reserve, "max_adjustment_pct": r.cap},
        "fwl": {"mi_shrinkage": a.shrink},
        "adjustment_overrides": {f: x.rate for f, x in saved.fields.items() if x.rate is not None},
    }


# ---------- A sale against the rules ----------


class Outside(BaseModel):
    """One way a sale falls outside the comp rules at their widest."""

    kind: Literal["area", "distance", "pct", "units", "same"]
    # The field (the area's level, for "area"); none for distance.
    field: str | None = None
    # How far off: miles away, the percent or units over or under the subject; none for "area" and "same".
    by: float | None = None


def outside(
    project_id: str, group: str, subject: dict[str, Any], sale: dict[str, Any], miles: float | None
) -> list[Outside]:
    """Where a sale falls outside the comp rules at their widest. The page words them."""
    saved = _read(project_id, group)
    levels, fields, _ = _columns(project_id, group)
    r = saved.comps or default(levels, fields)
    out: list[Outside] = []
    if r.area.start is not None and r.area.widen != "any":
        level = r.area.widen or r.area.start
        if level in subject and str(subject.get(level)) != str(sale.get(level)):
            out.append(Outside(kind="area", field=level))
    if r.distance is not None and miles is not None and miles > max(r.distance.start, r.distance.widen):
        out.append(Outside(kind="distance", by=round(miles, 2)))
    for b in r.bands:
        s, c = subject.get(b.field), sale.get(b.field)
        if s is None or c is None or (isinstance(s, float) and pd.isna(s)) or (isinstance(c, float) and pd.isna(c)):
            continue
        if b.unit == "same":
            if str(s) != str(c):
                out.append(Outside(kind="same", field=b.field))
            continue
        try:
            sv, cv = float(s), float(c)
        except (TypeError, ValueError):
            continue
        limit = max(b.start, b.widen)
        if b.unit == "pct":
            if sv and abs(cv - sv) / abs(sv) * 100 > limit + 1e-9:
                out.append(Outside(kind="pct", field=b.field, by=round((cv - sv) / abs(sv) * 100, 1)))
        elif abs(cv - sv) > limit + 1e-9:
            out.append(Outside(kind="units", field=b.field, by=cv - sv))
    return out
