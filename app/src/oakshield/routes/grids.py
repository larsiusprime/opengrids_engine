"""One parcel's grid: finding the subject, the grid itself, and how its rows are grouped (grids.py)."""

from __future__ import annotations

from collections.abc import Callable

from fastapi import APIRouter, HTTPException

from oakshield import grids, prep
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


def _grid(key: str, make: Callable[[], grids.Grid]) -> grids.Grid:
    def work() -> grids.Grid:
        from opengrids.errors import OpenGridsError, SubjectNotFoundError  # the engine loads when first needed

        try:
            return make()
        except SubjectNotFoundError:  # a KeyError: said before _answer takes it for a file that can't be read
            raise HTTPException(404, f"There's no parcel {key} in the model group.") from None
        except OpenGridsError as e:
            raise HTTPException(422, f"A grid couldn't be made: {e}") from None

    return _answer(work)


@router.get("/api/projects/{project_id}/grid/{group}/parcel/{key}")
def get_grid(project_id: str, group: str, key: str) -> grids.Grid:
    """The parcel's grid: its comps, each adjustment, and the model's value beside them."""
    load_project(project_id)
    return _grid(key, lambda: grids.grid(project_id, group, key))


class Comps(BaseModel):
    comps: list[prep.Pick]


@router.put("/api/projects/{project_id}/grid/{group}/parcel/{key}/comps")
def put_comps(project_id: str, group: str, key: str, body: Comps) -> grids.Grid:
    """The comps the defender chose for this grid, in order: kept, so it reopens the same way."""
    load_project(project_id)
    return _grid(key, lambda: grids.set_comps(project_id, group, key, body.comps))


class Added(BaseModel):
    fields: list[str]


@router.put("/api/projects/{project_id}/grid/{group}/parcel/{key}/fields")
def put_fields(project_id: str, group: str, key: str, body: Added) -> grids.Grid:
    """The fields the model doesn't use that this grid adjusts for (fitted to the sales); the comps stay."""
    load_project(project_id)
    return _grid(key, lambda: grids.set_added(project_id, group, key, body.fields))


@router.delete("/api/projects/{project_id}/grid/{group}/parcel/{key}/comps")
def reset_comps(project_id: str, group: str, key: str) -> grids.Grid:
    """Back to the rules' comps."""
    load_project(project_id)
    return _grid(key, lambda: grids.reset_comps(project_id, group, key))


@router.get("/api/projects/{project_id}/grid/{group}/parcel/{key}/sales")
def find_sale(project_id: str, group: str, key: str, q: str = "") -> list[grids.SaleMatch]:
    """Sales that could be the owner's comp for this parcel, and where each falls outside the comp rules."""
    load_project(project_id)
    return _answer(lambda: grids.find_sale(project_id, group, key, q))
