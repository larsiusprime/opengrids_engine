"""Projects: one jurisdiction's grids, stored as an ordinary folder.

Layout::

    <storage location>/<project name>/
        oakshield.json     OAK Shield's own state: everything the user chose
        in/                the files brought in (sales, parcels, model contributions, photos)

Projects can live anywhere (the storage location can change), so they are found by id through OAK Shield's list of
known projects (``appsettings``), plus a scan of the storage location.
"""

from __future__ import annotations

import datetime as dt
import os
import re
import shutil
import subprocess
import sys
import threading
import uuid
from pathlib import Path

from pydantic import Field

from oakshield import appsettings, atomic
from oakshield.models import BaseModel

META = "oakshield.json"


class NewProject(BaseModel):
    name: str = Field(description="Project name; also the folder name. Free text.")


class Project(BaseModel):
    id: str
    name: str
    revision: int = Field(default=0, description="Counts saved changes: a newer answer has a higher one.")
    created_at: dt.datetime


class ProjectEntry(Project):
    """A project as the list of projects shows it."""

    opened: dt.date | None = Field(description="When it was last opened on this computer; None: never.")
    lists: int = Field(description="How many protest lists it has.")
    accounts: int = Field(description="How many parcels are in one or more of its lists.")


# ---------- Finding projects ----------


def _register(project_id: str, folder: Path) -> None:
    with appsettings.changing() as s:
        s.projects[project_id] = str(folder)


def _read(folder: Path) -> Project | None:
    """The project in a folder; None for a damaged file."""
    try:
        return Project.model_validate_json(atomic.read_utf8(folder / META))
    except (OSError, ValueError):
        return None


def _discover() -> dict[str, Path]:
    """Known projects whose folders still exist, plus any found in the storage folder."""
    s = appsettings.load()
    found = {pid: Path(folder) for pid, folder in s.projects.items() if (Path(folder) / META).exists()}
    root = appsettings.storage_location()
    if root.is_dir():
        for meta in root.glob(f"*/{META}"):
            project = _read(meta.parent)
            if project is not None and project.id not in found:
                found[project.id] = meta.parent
    if found != {pid: Path(f) for pid, f in s.projects.items()}:
        with appsettings.changing() as now:
            now.projects = {pid: str(f) for pid, f in found.items()}
    return found


def project_dir(project_id: str) -> Path:
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]*", project_id):
        raise ValueError(f"Invalid project id: {project_id!r}")
    folder = appsettings.load().projects.get(project_id)
    if folder is None or not (Path(folder) / META).exists():
        folder = _discover().get(project_id)
    if folder is None:
        raise FileNotFoundError(f"Project not found: {project_id}")
    return Path(folder)


def list_projects() -> list[Project]:
    projects = [p for folder in _discover().values() if (p := _read(folder)) is not None]
    return sorted(projects, key=lambda p: p.created_at, reverse=True)


def entries() -> list[ProjectEntry]:
    """Every project, the most recently opened first (then the newest)."""
    from oakshield import protests

    opened = appsettings.load().opened
    found = []
    for p in list_projects():
        when = opened.get(p.id)
        n, accounts = protests.counts(p.id)
        found.append(
            ProjectEntry(
                **p.model_dump(), opened=dt.date.fromisoformat(when) if when else None, lists=n, accounts=accounts
            )
        )
    return sorted(found, key=lambda e: (e.opened or dt.date.min, e.created_at), reverse=True)


def mark_opened(project_id: str) -> None:
    project_dir(project_id)
    with appsettings.changing() as s:
        s.opened[project_id] = dt.date.today().isoformat()


def add_existing(folder: Path) -> Project:
    """A project from elsewhere (one someone shared): OAK Shield lists it, and opens it where it is. Its folder, or
    the oakshield.json in it (what Load… picks)."""
    if folder.is_file():
        folder = folder.parent
    if (folder / META).is_file():
        project = _read(folder)
    else:
        project = None
    if project is None:
        raise ValueError(f"{folder} isn't an OAK Shield project folder (it has no {META}).")
    known = appsettings.load().projects.get(project.id)
    if known is not None and Path(known).resolve() != folder.resolve() and (Path(known) / META).exists():
        raise ValueError(f"{project.name} is already in the list, from {known}.")
    _register(project.id, folder)
    return project


def load(project_id: str) -> Project:
    return Project.model_validate_json(atomic.read_utf8(project_dir(project_id) / META))


def save(project: Project, folder: Path | None = None) -> None:
    """Write oakshield.json whole. A change holds `lock` from the load to the save (routes/common.editing does)."""
    folder = folder or project_dir(project.id)
    atomic.save_text(folder / META, project.model_dump_json(indent=2))


def inputs_dir(project_id: str) -> Path:
    """The project's in/ folder: the files brought in."""
    return project_dir(project_id) / "in"


# One lock per project, held by a change from loading the project to saving it: the app answers requests on several
# threads, and the page can send two changes at once.
_locks: dict[str, threading.RLock] = {}
_locks_guard = threading.Lock()


def lock(project_id: str) -> threading.RLock:
    """The project's lock. Re-entrant, so code holding it can call code that takes it again."""
    with _locks_guard:
        return _locks.setdefault(project_id, threading.RLock())


# ---------- Creating ----------

_UNSAFE = re.compile(r'[<>:"/\\|?*\x00-\x1f]')


def folder_name(name: str) -> str:
    """A folder name that works on Windows and Linux: unsafe characters become spaces."""
    clean = " ".join(_UNSAFE.sub(" ", name).split()).rstrip(". ")
    return clean or "Project"


def _new_folder(name: str) -> Path:
    root = appsettings.storage_location()
    base = folder_name(name)
    folder, n = root / base, 2
    while folder.exists():
        folder, n = root / f"{base} ({n})", n + 1
    return folder


def create(new: NewProject) -> Project:
    """A new, empty project: its folder and in/."""
    project = Project(id=uuid.uuid4().hex[:12], name=new.name, created_at=dt.datetime.now(dt.UTC))
    folder = _new_folder(new.name)
    (folder / "in").mkdir(parents=True, exist_ok=True)
    save(project, folder)
    _register(project.id, folder)
    return project


# ---------- On disk ----------


def disk_usage(project_id: str) -> tuple[int, int]:
    """(bytes, files) in the project folder."""
    total = files = 0
    for f in project_dir(project_id).rglob("*"):
        if f.is_file():
            total += f.stat().st_size
            files += 1
    return total, files


def delete(project_id: str) -> None:
    """Send the project folder to the Recycle Bin (desktop trash on Linux), and forget it."""
    from send2trash import send2trash

    folder = project_dir(project_id)
    send2trash(str(folder))
    with appsettings.changing() as s:
        s.projects.pop(project_id, None)


def show_in_folder(project_id: str) -> None:
    _open_in_file_manager(project_dir(project_id))


def _open_in_file_manager(folder: Path) -> None:
    if sys.platform == "win32":
        os.startfile(folder)  # type: ignore[attr-defined]  # noqa: S606
    elif sys.platform == "darwin":
        subprocess.Popen(["open", str(folder)])
    elif shutil.which("xdg-open"):
        subprocess.Popen(["xdg-open", str(folder)])
    else:
        raise OSError("No file manager found to open the folder.")
