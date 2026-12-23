"""A grid prepared by hand (SPEC D21): which comps a parcel's grid shows, when the defender has changed them: one
swapped in from the reserve list, a custom comp added, one moved or removed; and any field the model doesn't use that
the grid was asked to adjust for (at a hearing: "show me bedrooms"). Kept per parcel, so the grid reopens the same way.
Reset gives the rules' comps back; the added fields stay until each is taken out.

    <project>/data/prep/<group>/<key>.json    the comps, in order, and which are custom; the fields added
"""

from __future__ import annotations

from urllib.parse import quote

from oakshield import atomic, data
from oakshield.models import BaseModel


class Pick(BaseModel):
    key: str
    # Brought by the owner (or their agent), not found by the rules.
    owner: bool = False


class Prep(BaseModel):
    # None: the rules' comps.
    comps: list[Pick] | None = None
    # Fields the model doesn't use, added to this grid, in the order added.
    added: list[str] = []


def _dir(project_id: str, group: str):
    data.source_of(project_id, group)
    return data.group_dir(project_id, group).parent.parent / "prep" / group


def _path(project_id: str, group: str, key: str):
    return _dir(project_id, group) / f"{quote(key, safe='')}.json"


def read(project_id: str, group: str, key: str) -> Prep | None:
    path = _path(project_id, group, key)
    if not path.is_file():
        return None
    return Prep.model_validate_json(atomic.read_utf8(path))


def save(project_id: str, group: str, key: str, prep: Prep) -> None:
    if prep.comps is None and not prep.added:
        forget(project_id, group, key)
        return
    keys = [p.key for p in prep.comps or []]
    if len(keys) != len(set(keys)):
        raise data.Problem("A comp is in the grid twice.")
    path = _path(project_id, group, key)
    path.parent.mkdir(parents=True, exist_ok=True)
    atomic.save_text(path, prep.model_dump_json(indent=2))


def forget(project_id: str, group: str, key: str) -> None:
    _path(project_id, group, key).unlink(missing_ok=True)


def prepared(project_id: str, group: str) -> set[str]:
    """The parcels in a model group with a grid prepared by hand."""
    from urllib.parse import unquote

    try:
        folder = _dir(project_id, group)
    except data.Problem:
        return set()
    if not folder.is_dir():
        return set()
    return {
        unquote(p.stem)
        for p in folder.glob("*.json")
        if Prep.model_validate_json(atomic.read_utf8(p)).comps is not None
    }
