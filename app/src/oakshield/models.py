"""The base of every model OAK Shield answers with."""

from __future__ import annotations

from pydantic import BaseModel as _PydanticBase
from pydantic import ConfigDict


class BaseModel(_PydanticBase):
    """Fields with defaults are always present in responses, and the schema says so, so the generated TypeScript
    types are exact (no spurious optionals)."""

    model_config = ConfigDict(json_schema_serialization_defaults_required=True)
