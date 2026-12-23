"""A model group's rules (rules.py): its comp rules and its field rules, set in Setup."""

from __future__ import annotations

from fastapi import APIRouter

from oakshield import rules
from oakshield.models import BaseModel
from oakshield.routes.common import load_project
from oakshield.routes.data import _answer

router = APIRouter()


@router.get("/api/projects/{project_id}/rules/{group}")
def get_rules(project_id: str, group: str) -> rules.RulesView:
    """The group's comp rules: the user's, or the defaults."""
    load_project(project_id)
    return _answer(lambda: rules.view(project_id, group))


@router.put("/api/projects/{project_id}/rules/{group}")
def put_rules(project_id: str, group: str, body: rules.CompRules) -> rules.RulesView:
    load_project(project_id)
    return _answer(lambda: rules.save(project_id, group, body))


@router.delete("/api/projects/{project_id}/rules/{group}")
def reset_rules(project_id: str, group: str) -> rules.RulesView:
    """Back to the defaults."""
    load_project(project_id)
    return _answer(lambda: rules.reset(project_id, group))


@router.get("/api/projects/{project_id}/rules/{group}/fields")
def get_field_rules(project_id: str, group: str) -> rules.FieldRulesView:
    load_project(project_id)
    return _answer(lambda: rules.field_rules(project_id, group))


class FieldRules(BaseModel):
    fields: dict[str, rules.FieldRule]


@router.put("/api/projects/{project_id}/rules/{group}/fields")
def put_field_rules(project_id: str, group: str, body: FieldRules) -> rules.FieldRulesView:
    load_project(project_id)
    return _answer(lambda: rules.save_field_rules(project_id, group, body.fields))
