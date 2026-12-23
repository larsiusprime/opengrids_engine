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

from oakshield import atomic, data, prep, rules
from oakshield.models import BaseModel

Suggested = Literal["house", "location", "other", "added"]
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
    """The fields the model uses, in its order: the ones the row groups hold (a field added to one grid isn't)."""
    ds = data.dataset(project_id, group)
    modeled = set(ds.modeled_features)
    return [f for f in ds.fields if f in modeled]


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
    # Who chose it: the rules, the defender by hand, or the owner (their own comp).
    by: Literal["rules", "hand", "owner"] = "rules"


class Bench(Parcel):
    """A sale on the reserve list behind the grid, best first: what a comp can be swapped for."""

    sale_date: str | None
    sale_price_time_adj: float | None
    distance_miles: float | None
    total_adjustment: float
    adjusted_price: float
    # Clears the comp rules' checks (no net adjustment past the cap, no adjusted price below 0).
    passes: bool


class Widened(BaseModel):
    """One step the search widened by, the first first."""

    # ladder: the area went up a level; relax: a rule loosened; drop: a rule let go.
    action: Literal["ladder", "relax", "drop"]
    kind: str | None
    field: str | None
    # The level or limit it widened to (none for drop), and in what (mi, %, units).
    to: str | float | None = None
    unit: str | None = None


class Search(BaseModel):
    """How the comps were found: the sales that passed the rules, how many the search wanted (the larger of "widen
    below" and so many per field the model adjusts), and how far each rule widened to reach them."""

    sales: int
    needed: int
    widened: list[Widened]


class Row(BaseModel):
    field: str
    subject: Any
    # One per comp, in the grid's order.
    values: list[Any]
    adjustments: list[float]
    # The rate per unit applied (none for a field with kinds, whose rate is per kind), and where it came from: the
    # model, a fixed rate (the field's rules), or the model's rate set to $0 for going against the field's direction.
    rate: float | None = None
    # sales: a field the model doesn't use, added to this grid, its rate fitted to the sales holding the model fixed.
    source: Literal["model", "fixed", "zero", "sales"] = "model"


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
    bench: list[Bench]
    search: Search
    # Fields the model doesn't use that this grid could be asked to adjust for, and those it has been (prep.py).
    addable: list[str] = []
    added: list[str] = []
    # The comps were changed by hand (prep.py): Reset gives the rules' comps back.
    edited: bool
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


def _code(v: object) -> str | None:
    """A categorical value as the code it is: a whole number without ".0", anything else as its text."""
    v = _plain(v)
    if v is None or isinstance(v, str):
        return v
    if isinstance(v, float) and v.is_integer():
        return str(int(v))
    return str(v)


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


def _search(audit: list[dict[str, Any]]) -> Search:
    """Each rule's last step only: "year built to 10", not each step on the way."""
    steps: dict[tuple[str | None, str | None], Widened] = {}
    for entry in audit:
        change = entry.get("change") or {}
        action = change.get("action")
        if action not in ("ladder", "relax", "drop"):
            continue
        to = change.get("to")
        place = (change.get("kind"), change.get("field"))
        steps.pop(place, None)
        steps[place] = Widened(
            action=action,
            kind=change.get("kind"),
            field=change.get("field"),
            to=to if isinstance(to, (str, int, float)) else None,
            unit=change.get("unit"),
        )
    last = audit[-1] if audit else {}
    return Search(sales=int(last.get("comps", 0)), needed=int(last.get("needed", 0)), widened=list(steps.values()))


def grid(project_id: str, group: str, key: str) -> Grid:
    """The parcel's grid by the group's rules, or with the comps prepared for it by hand (prep.py)."""
    from opengrids import CompGridEngine

    t0 = time.perf_counter()
    ds = data.dataset(project_id, group)
    cfg = rules.config(project_id, group)
    engine = CompGridEngine(ds, cfg)
    by_rules = engine.grid(key)
    mine = prep.read(project_id, group, key)
    can_add = data.addable(ds)
    added = [f for f in (mine.added if mine else []) if f in can_add]
    hand = mine.comps if mine else None
    if not added and hand is None:
        result = by_rules
    else:
        # A field added keeps the same comps: the rules', or those chosen by hand.
        keys = [p.key for p in hand] if hand is not None else [str(c.get(ds.key)) for c in by_rules.comps]
        more = {"adj_fields": [*ds.modeled_features, *added]} if added else None
        result = engine.grid(key, comps=keys, config=more)
    picked_by_rules = {str(c.get(ds.key)) for c in by_rules.comps}
    owners = {p.key for p in hand if p.owner} if hand else set()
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
                by="owner" if k in owners else "rules" if k in picked_by_rules else "hand",
            )
        )
    bench = []
    for b in result.bench:
        k, address, photo = parcel(b["key"])
        bench.append(
            Bench(
                key=k,
                address=address,
                photo=photo,
                sale_date=_day(b.get("sale_date")),
                sale_price_time_adj=_num(b.get("sale_price_time_adj")),
                distance_miles=_num(b.get("distance_miles")),
                total_adjustment=_num(b.get("total_adj")) or 0.0,
                adjusted_price=_num(b.get("final_price")) or 0.0,
                passes=bool(b.get("passes")),
            )
        )
    fixed = set(cfg.get("adjustment_overrides") or {})
    zeroed = {c["name"] for c in result.clamped_fields}
    adjusted = [n["name"] for n in out["adjustment_features"]]
    subject_features = out["subject"]["features"]

    def row(f: str) -> Row:
        rate = result.unit_adjs.get(f)
        # A categorical field (census block group, zoning, ZIP...) is a code, not a quantity: sent as its text, so
        # it's never shown as a number ("510,594,001").
        show = _code if ds.is_categorical(f) else _plain
        return Row(
            field=f,
            subject=show(subject_features.get(f, {}).get("value")),
            values=[show(c["features"].get(f)) for c in out["comps"]],
            adjustments=[_num(c["adjustments"].get(f)) or 0.0 for c in out["comps"]],
            rate=None if isinstance(rate, dict) else _num(rate),
            source="fixed" if f in fixed else "zero" if f in zeroed else "sales" if f in added else "model",
        )

    groups = []
    placed: set[str] = set()
    for g in setup(project_id, group).groups:
        rows = [row(f) for f in g.fields if f in adjusted]
        placed.update(r.field for r in rows)
        if rows:
            totals = [sum(r.adjustments[i] for r in rows) for i in range(len(comps))]
            groups.append(Group(name=g.name, key=g.key, each=g.each, rows=rows, totals=totals))
    # The fields added to this grid: one group of their own, after the model's.
    extra = [row(f) for f in added if f in adjusted]
    placed.update(added)
    if extra:
        totals = [sum(r.adjustments[i] for r in extra) for i in range(len(comps))]
        groups.append(Group(name=None, key="added", each=True, rows=extra, totals=totals))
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
        bench=bench,
        search=_search(by_rules.peel_audit),
        addable=[f for f in can_add if f not in added],
        added=added,
        edited=hand is not None,
        time_adjusted=data.facts(project_id, group, addresses).time_adjusted,
        lowest=min(prices) if prices else None,
        highest=max(prices) if prices else None,
        took=round(time.perf_counter() - t0, 2),
    )


# ---------- Preparing a grid by hand (D21) ----------


def set_comps(project_id: str, group: str, key: str, comps: list[prep.Pick]) -> Grid:
    """Keep the comps the defender chose for the parcel's grid, in order, and give back the grid."""
    ds = data.dataset(project_id, group)
    for p in comps:
        if not ds.has_sale(p.key):
            raise data.Problem(f"There's no sale of {p.key} in the model group.")
    mine = prep.read(project_id, group, key)
    prep.save(project_id, group, key, prep.Prep(comps=comps, added=mine.added if mine else []))
    return grid(project_id, group, key)


def set_added(project_id: str, group: str, key: str, fields: list[str]) -> Grid:
    """The fields the model doesn't use that the parcel's grid adjusts for, in order; the comps stay as they are."""
    can_add = set(data.addable(data.dataset(project_id, group)))
    for f in fields:
        if f not in can_add:
            raise data.Problem(f"{f} isn't a field this grid can add.")
    mine = prep.read(project_id, group, key)
    prep.save(project_id, group, key, prep.Prep(comps=mine.comps if mine else None, added=list(dict.fromkeys(fields))))
    return grid(project_id, group, key)


def reset_comps(project_id: str, group: str, key: str) -> Grid:
    """Back to the rules' comps; any field added stays."""
    mine = prep.read(project_id, group, key)
    prep.save(project_id, group, key, prep.Prep(added=mine.added if mine else []))
    return grid(project_id, group, key)


class SaleMatch(BaseModel):
    """A sale that could be the owner's comp, and where it falls outside the comp rules."""

    key: str
    address: str | None
    sale_date: str | None
    sale_price: float | None
    distance_miles: float | None
    outside: list[rules.Outside]


def _miles(a: dict[str, Any], b: dict[str, Any], lat: str, lng: str) -> float | None:
    import math

    pts = [_num(a.get(lat)), _num(a.get(lng)), _num(b.get(lat)), _num(b.get(lng))]
    if any(p is None for p in pts):
        return None
    la1, lo1, la2, lo2 = (math.radians(cast(float, p)) for p in pts)
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 3958.8 * 2 * math.asin(math.sqrt(h))


def find_sale(project_id: str, group: str, key: str, query: str, limit: int = 8) -> list[SaleMatch]:
    """Sales in the model group whose parcel ID or address holds what's typed, as for finding a parcel, each with
    where it falls outside the comp rules for this subject."""
    q = query.strip().upper()
    if not q:
        return []
    ds = data.dataset(project_id, group)
    subject = ds.subject(key)
    addresses = data._addresses(project_id) or {}
    keys = dict.fromkeys(str(k) for k in ds.sales[ds.key])
    words = q.split()
    ranked: list[tuple[int, str, str]] = []
    for k in keys:
        mk = data.match_key(k)
        a = (addresses.get(mk) or "").upper()
        if k.upper() == q or mk == data.match_key(q):
            rank = 0
        elif k.upper().startswith(q) or mk.startswith(q):
            rank = 1
        elif a.startswith(q):
            rank = 2
        elif a and all(w in a for w in words):
            rank = 3
        else:
            continue
        ranked.append((rank, a or k, k))
    ranked.sort()
    out = []
    for _, _, k in ranked[:limit]:
        if k == str(key):
            continue
        sale = ds.sales_row(k) or {}
        miles = _miles(subject, sale, ds.lat_field, ds.lng_field)
        out.append(
            SaleMatch(
                key=k,
                address=addresses.get(data.match_key(k)),
                sale_date=_day(sale.get(ds.sale_date_field)),
                sale_price=_num(sale.get(ds.sale_price_field)),
                distance_miles=None if miles is None else round(miles, 2),
                outside=rules.outside(project_id, group, subject, sale, miles),
            )
        )
    return out
