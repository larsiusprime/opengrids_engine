"""One parcel's grid: finding the subject, the grid itself, and how its rows are grouped (grids.py)."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException

from oakshield import grids
from oakshield.models import BaseModel
from oakshield.routes.common import load_project
from oakshield.routes.data import _answer

router = APIRouter()


@router.get("/api/projects/{project_id}/grid/{group}/find")
def find(project_id: str, group: str, q: str = "") -> grids.Matches:
    """The parcels whose ID or street address holds what's typed, the likeliest first."""
    load_project(project_id)
    return _answer(lambda: grids.find(project_id, group, q))


@router.get("/api/projects/{project_id}/grid/{group}/setup")
def get_setup(project_id: str, group: str) -> grids.GridSetupView:
    """How the grid's rows are grouped: the user's, or the suggestion."""
    load_project(project_id)
    return _answer(lambda: grids.setup(project_id, group))


class Groups(BaseModel):
    groups: list[grids.FieldGroup]


@router.put("/api/projects/{project_id}/grid/{group}/setup")
def put_setup(project_id: str, group: str, body: Groups) -> grids.GridSetupView:
    load_project(project_id)
    return _answer(lambda: grids.save_setup(project_id, group, body.groups))


@router.delete("/api/projects/{project_id}/grid/{group}/setup")
def reset_setup(project_id: str, group: str) -> grids.GridSetupView:
    """Back to the suggested grouping."""
    load_project(project_id)
    return _answer(lambda: grids.reset_setup(project_id, group))


@router.get("/api/projects/{project_id}/grid/{group}/parcel/{key}")
def get_grid(project_id: str, group: str, key: str) -> grids.Grid:
    """The parcel's grid: its comps, each adjustment, and the model's value beside them."""
    load_project(project_id)

    def work() -> grids.Grid:
        from opengrids.errors import OpenGridsError, SubjectNotFoundError  # the engine loads when first needed

        try:
            return grids.grid(project_id, group, key)
        except SubjectNotFoundError:  # a KeyError: said before _answer takes it for a file that can't be read
            raise HTTPException(404, f"There's no parcel {key} in the model group.") from None
        except OpenGridsError as e:
            raise HTTPException(422, f"A grid couldn't be made: {e}") from None

    return _answer(work)
