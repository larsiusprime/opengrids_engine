"""A project's data: the model and its sales, addresses and photos (data.py)."""

from __future__ import annotations

from collections.abc import Callable
from pathlib import Path
from typing import Literal, TypeVar

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

from oakshield import data
from oakshield.models import BaseModel
from oakshield.routes.common import load_project

router = APIRouter()
T = TypeVar("T")
Kind = Literal["addresses", "photos"]


def _answer(work: Callable[[], T]) -> T:
    """Run a change, saying what's wrong with the user's choice as a 422, and a stop as a 409."""
    try:
        return work()
    except data.Problem as e:
        raise HTTPException(422, str(e)) from None
    except data.Stopped:
        raise HTTPException(409, "Stopped. Nothing was changed.") from None
    except (OSError, ValueError, KeyError) as e:
        # A file that can't be read as it should (damaged, open in Excel, the wrong shape): said, not a crash.
        raise HTTPException(422, f"That couldn't be read: {e}") from None


class Folder(BaseModel):
    folder: str


class File(BaseModel):
    path: str


@router.get("/api/projects/{project_id}/data")
def get_data(project_id: str) -> data.DataSummary:
    load_project(project_id)
    return data.summary(project_id)


@router.post("/api/projects/{project_id}/data/model/inspect")
def inspect_model(project_id: str, body: Folder) -> data.FolderInfo:
    """What a folder offers: its model groups and their models."""
    load_project(project_id)
    return _answer(lambda: data.inspect_folder(Path(body.folder)))


@router.put("/api/projects/{project_id}/data/model")
def set_models(project_id: str, body: data.ChooseModels) -> data.DataSummary:
    """Bring in one model for each chosen model group (a snapshot of each), replacing those before."""
    load_project(project_id)
    _answer(lambda: data.import_models(project_id, body))
    return data.summary(project_id)


@router.post("/api/projects/{project_id}/data/addresses/inspect")
def inspect_addresses(project_id: str, body: File) -> data.TableInfo:
    """A parcel file's columns, and the key and address columns it most likely has."""
    load_project(project_id)
    return _answer(lambda: data.inspect_addresses(project_id, Path(body.path)))


@router.put("/api/projects/{project_id}/data/addresses")
def set_addresses(project_id: str, body: data.ChooseAddresses) -> data.DataSummary:
    load_project(project_id)
    _answer(lambda: data.import_addresses(project_id, body))
    return data.summary(project_id)


class Skip(BaseModel):
    skip: bool


@router.put("/api/projects/{project_id}/data/addresses/skip")
def skip_addresses(project_id: str, body: Skip) -> data.DataSummary:
    """Go on without street addresses (or take that back): subjects are then found by parcel ID only."""
    load_project(project_id)
    data.skip_addresses(project_id, body.skip)
    return data.summary(project_id)


@router.get("/api/projects/{project_id}/data/addresses/missing")
def missing_addresses(project_id: str) -> data.Missing:
    """The model's parcels with no street address: how many, and the first of them."""
    load_project(project_id)
    return data.missing_addresses(project_id)


@router.put("/api/projects/{project_id}/data/photos")
def set_photos(project_id: str, body: Folder) -> data.DataSummary:
    load_project(project_id)
    _answer(lambda: data.set_photos(project_id, Path(body.folder)))
    return data.summary(project_id)


@router.delete("/api/projects/{project_id}/data/{kind}")
def remove(project_id: str, kind: Kind) -> data.DataSummary:
    """Take a source off the project; restore puts it back."""
    load_project(project_id)
    data.remove(project_id, kind)
    return data.summary(project_id)


@router.post("/api/projects/{project_id}/data/{kind}/restore")
def restore(project_id: str, kind: Kind) -> data.DataSummary:
    load_project(project_id)
    _answer(lambda: data.restore(project_id, kind))
    return data.summary(project_id)


@router.post("/api/projects/{project_id}/data/stop")
def stop(project_id: str) -> None:
    """Stop bringing in models; the ones before stay."""
    load_project(project_id)
    data.stop(project_id)


@router.get("/api/projects/{project_id}/photos/{key}", response_class=FileResponse)
def get_photo(project_id: str, key: str) -> FileResponse:
    load_project(project_id)
    path = data.photo(project_id, key)
    if path is None:
        raise HTTPException(404, "No photo of that parcel.")
    return FileResponse(path, headers={"Cache-Control": "private, max-age=3600"})
