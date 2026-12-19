"""Protest lists (protests.py): bring one in from a table of account IDs, open one, rename or remove one."""

from __future__ import annotations

from pathlib import Path

from fastapi import APIRouter

from oakshield import protests
from oakshield.models import BaseModel
from oakshield.routes.common import load_project
from oakshield.routes.data import File, _answer

router = APIRouter()


class Name(BaseModel):
    name: str


@router.get("/api/projects/{project_id}/lists")
def get_lists(project_id: str) -> list[protests.ListEntry]:
    load_project(project_id)
    return protests.lists(project_id)


@router.post("/api/projects/{project_id}/lists/inspect")
def inspect_list(project_id: str, body: File) -> protests.ListFile:
    """A table's columns, and the one that most likely holds the account IDs."""
    load_project(project_id)
    return _answer(lambda: protests.inspect(project_id, Path(body.path)))


@router.post("/api/projects/{project_id}/lists")
def add_list(project_id: str, body: protests.AddList) -> protests.ListEntry:
    load_project(project_id)
    return _answer(lambda: protests.add(project_id, body))


@router.get("/api/projects/{project_id}/lists/{list_id}")
def get_list(project_id: str, list_id: str) -> protests.ListView:
    load_project(project_id)
    return _answer(lambda: protests.view(project_id, list_id))


@router.patch("/api/projects/{project_id}/lists/{list_id}")
def rename_list(project_id: str, list_id: str, body: Name) -> protests.ListEntry:
    load_project(project_id)
    return _answer(lambda: protests.rename(project_id, list_id, body.name))


@router.delete("/api/projects/{project_id}/lists/{list_id}")
def remove_list(project_id: str, list_id: str) -> None:
    load_project(project_id)
    _answer(lambda: protests.remove(project_id, list_id))


@router.post("/api/projects/{project_id}/lists/{list_id}/restore")
def restore_list(project_id: str, list_id: str) -> protests.ListEntry:
    load_project(project_id)
    return _answer(lambda: protests.restore(project_id, list_id))
