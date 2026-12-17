"""Projects: list, create, open, show in the file manager, delete."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException

from oakshield import projects
from oakshield.models import BaseModel
from oakshield.routes.common import editing, load_project

router = APIRouter()


class DiskUsage(BaseModel):
    bytes: int
    files: int
    folder: str


@router.get("/api/projects")
def list_projects() -> list[projects.Project]:
    return projects.list_projects()


@router.post("/api/projects")
def create_project(body: projects.NewProject) -> projects.Project:
    name = body.name.strip()
    if not name:
        raise HTTPException(422, "Give the project a name.")
    return projects.create(projects.NewProject(name=name))


@router.get("/api/projects/{project_id}")
def get_project(project_id: str) -> projects.Project:
    return load_project(project_id)


class Rename(BaseModel):
    name: str


@router.patch("/api/projects/{project_id}")
def rename_project(project_id: str, body: Rename) -> projects.Project:
    """A new name for the project (its folder keeps its name)."""
    name = body.name.strip()
    if not name:
        raise HTTPException(422, "Give the project a name.")
    with editing(project_id) as project:
        project.name = name
    return project


@router.get("/api/projects/{project_id}/disk")
def project_disk(project_id: str) -> DiskUsage:
    load_project(project_id)
    size, files = projects.disk_usage(project_id)
    return DiskUsage(bytes=size, files=files, folder=str(projects.project_dir(project_id)))


@router.delete("/api/projects/{project_id}")
def delete_project(project_id: str) -> None:
    with projects.lock(project_id):  # a change saved after it would bring oakshield.json back
        load_project(project_id)
        try:
            projects.delete(project_id)
        except OSError as e:
            raise HTTPException(500, f"Couldn't move the project to the Recycle Bin: {e}") from e


@router.post("/api/projects/{project_id}/show-in-folder")
def show_in_folder(project_id: str) -> None:
    load_project(project_id)
    try:
        projects.show_in_folder(project_id)
    except OSError as e:
        raise HTTPException(500, str(e)) from e
