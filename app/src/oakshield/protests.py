"""Protest lists (SPEC §7): named sets of a project's parcels to work through, such as an agent's filing or a week's
hearings. A list is brought in from a table of account IDs (CSV, Parquet or Excel). OAK Shield keeps no status for
its accounts: a list is only which parcels, in the file's order.

Layout, in the project's data folder::

    lists/<id>.json            one list: its name, the file it came from, its parcels
    lists/removed/<id>.json    a list removed, until it's brought back (Undo) or another is removed

An ID in the file is matched to the model's parcels as other files are (data.match_key: ``0030`` is ``30``). IDs that
match no parcel are kept with the list, so the page can say which.
"""

from __future__ import annotations

import datetime as dt
import shutil
import uuid
from pathlib import Path

import pandas as pd

from oakshield import atomic, data, projects, tables
from oakshield.models import BaseModel

LISTS = "lists"
REMOVED = "removed"


class ProtestList(BaseModel):
    id: str
    name: str
    filename: str
    added: dt.date
    keys: list[str]
    missing: list[str]


class ListEntry(BaseModel):
    id: str
    name: str
    filename: str
    added: dt.date
    accounts: int
    missing: int


class Account(BaseModel):
    key: str
    group: str
    address: str | None
    # Its grid's comps were changed by hand (prep.py).
    edited: bool = False


class ListView(BaseModel):
    list: ListEntry
    accounts: list[Account]
    missing: list[str]


class ListFile(BaseModel):
    """A table of account IDs, before it's brought in: its columns, and the one most of whose values are parcels."""

    path: str
    filename: str
    columns: list[str]
    rows: int
    key_column: str | None
    matches: int


class AddList(BaseModel):
    path: str
    name: str
    key_column: str


def _folder(project_id: str) -> Path:
    return data._dir(project_id, LISTS)


def _path(project_id: str, list_id: str) -> Path:
    if not list_id.isalnum():
        raise data.Problem("There's no such list.")
    return _folder(project_id) / f"{list_id}.json"


def _read(path: Path) -> ProtestList:
    return ProtestList.model_validate_json(atomic.read_utf8(path))


def _entry(p: ProtestList) -> ListEntry:
    return ListEntry(
        id=p.id, name=p.name, filename=p.filename, added=p.added, accounts=len(p.keys), missing=len(p.missing)
    )


def _parcels(project_id: str) -> dict[str, tuple[str, str]]:
    """Every model group's parcels: matching key -> (the model's key, its model group)."""
    found: dict[str, tuple[str, str]] = {}
    for m in data.load(project_id).models:
        path = data.group_dir(project_id, m.model_group) / "universe.parquet"
        if path.is_file():
            for k in pd.read_parquet(path, columns=["key"])["key"]:
                found.setdefault(data.match_key(k), (str(k), m.model_group))
    return found


def lists(project_id: str) -> list[ListEntry]:
    """The project's lists, the newest first."""
    folder = _folder(project_id)
    if not folder.is_dir():
        return []
    found = []
    for path in folder.glob("*.json"):
        try:
            found.append(_read(path))
        except (OSError, ValueError):
            continue  # a damaged file isn't a list
    found.sort(key=lambda p: (p.added, p.name), reverse=True)
    return [_entry(p) for p in found]


def counts(project_id: str) -> tuple[int, int]:
    """(lists, accounts): how many lists, and how many parcels are in one or more of them."""
    folder = _folder(project_id)
    if not folder.is_dir():
        return 0, 0
    n, keys = 0, set[str]()
    for path in folder.glob("*.json"):
        try:
            keys.update(_read(path).keys)
            n += 1
        except (OSError, ValueError):
            continue
    return n, len(keys)


def inspect(project_id: str, path: Path) -> ListFile:
    """A table's columns, and the one whose values match the most parcels (its account IDs)."""
    if not path.is_file():
        raise data.Problem(f"There's no file at {path}.")
    if tables.kind(path) is None:
        raise data.Problem(f"{path.name} isn't a table OAK Shield can read (CSV, Parquet or Excel).")
    names = tables.columns(path)
    frame = tables.read(path, names, text=names)
    parcels = _parcels(project_id)
    best, column = 0, None
    for name in names:
        found = sum(1 for v in frame[name].dropna().unique() if data.match_key(v) in parcels)
        if found > best:
            best, column = found, name
    return ListFile(path=str(path), filename=path.name, columns=names, rows=len(frame), key_column=column, matches=best)


def add(project_id: str, choice: AddList) -> ListEntry:
    """A new list from the chosen column: its parcels in the file's order, each once."""
    name = choice.name.strip()
    if not name:
        raise data.Problem("Give the list a name.")
    path = Path(choice.path)
    if not path.is_file():
        raise data.Problem(f"There's no file at {path}.")
    if choice.key_column not in tables.columns(path):
        raise data.Problem(f"{path.name} has no column {choice.key_column}.")
    values = tables.read(path, [choice.key_column], text=[choice.key_column])[choice.key_column].dropna()
    parcels = _parcels(project_id)
    keys: list[str] = []
    missing: list[str] = []
    seen: set[str] = set()
    for v in values:
        text = str(v).strip()
        match = data.match_key(text)
        if not text or match in seen:
            continue
        seen.add(match)
        if match in parcels:
            keys.append(parcels[match][0])
        else:
            missing.append(text)
    if not keys:
        raise data.Problem(f"None of the IDs in {choice.key_column} are parcels in this project's model.")
    made = ProtestList(
        id=uuid.uuid4().hex[:12],
        name=name,
        filename=path.name,
        added=dt.date.today(),
        keys=keys,
        missing=missing,
    )
    with projects.lock(project_id):
        atomic.save_text(_path(project_id, made.id), made.model_dump_json(indent=1))
    return _entry(made)


def view(project_id: str, list_id: str) -> ListView:
    """A list's accounts, each with its model group and street address."""
    path = _path(project_id, list_id)
    if not path.is_file():
        raise data.Problem("There's no such list.")
    p = _read(path)
    parcels = _parcels(project_id)
    addresses = data._addresses(project_id) or {}
    from oakshield import prep

    edited: dict[str, set[str]] = {}
    accounts = []
    for key in p.keys:
        match = data.match_key(key)
        if match in parcels:
            group = parcels[match][1]
            if group not in edited:
                edited[group] = {data.match_key(k) for k in prep.prepared(project_id, group)}
            accounts.append(Account(key=key, group=group, address=addresses.get(match), edited=match in edited[group]))
    return ListView(list=_entry(p), accounts=accounts, missing=p.missing)


def rename(project_id: str, list_id: str, name: str) -> ListEntry:
    name = name.strip()
    if not name:
        raise data.Problem("Give the list a name.")
    with projects.lock(project_id):
        path = _path(project_id, list_id)
        if not path.is_file():
            raise data.Problem("There's no such list.")
        p = _read(path)
        p.name = name
        atomic.save_text(path, p.model_dump_json(indent=1))
    return _entry(p)


def remove(project_id: str, list_id: str) -> None:
    """Take a list off, keeping it until another is removed (Undo brings it back)."""
    with projects.lock(project_id):
        path = _path(project_id, list_id)
        if not path.is_file():
            raise data.Problem("There's no such list.")
        removed = _folder(project_id) / REMOVED
        shutil.rmtree(removed, ignore_errors=True)
        removed.mkdir(parents=True)
        path.replace(removed / path.name)


def restore(project_id: str, list_id: str) -> ListEntry:
    with projects.lock(project_id):
        kept = _folder(project_id) / REMOVED / f"{list_id}.json"
        if not list_id.isalnum() or not kept.is_file():
            raise data.Problem("That list can't be brought back now.")
        kept.replace(_path(project_id, list_id))
        return _entry(_read(_path(project_id, list_id)))
