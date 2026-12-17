"""What several routers share: a project loaded or a 404, and a project to change."""

from __future__ import annotations

from collections.abc import Iterator
from contextlib import contextmanager

from fastapi import HTTPException

from oakshield import projects


def load_project(project_id: str) -> projects.Project:
    try:
        return projects.load(project_id)
    except (FileNotFoundError, ValueError):
        raise HTTPException(404, "Project not found") from None


@contextmanager
def editing(project_id: str) -> Iterator[projects.Project]:
    """The project, to change in the block: loaded, then saved when the block ends, with no other change to it in
    between (projects.lock). An exception in the block saves nothing. Every route that changes a project changes it
    here, or holds projects.lock itself."""
    with projects.lock(project_id):
        project = load_project(project_id)
        before = project.model_dump_json()
        yield project
        if project.model_dump_json() == before:
            return
        project.revision += 1
        projects.save(project)
