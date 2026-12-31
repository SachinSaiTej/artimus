"""What goes over the wire. Names and dates match the browser's own records."""

import json
import re
from datetime import UTC, datetime
from importlib.resources import files
from typing import Annotated, Any

import jsonschema_rs
from pydantic import AfterValidator, AwareDatetime, BaseModel, ConfigDict, Field, PlainSerializer
from pydantic.alias_generators import to_camel
from pydantic_core import to_json

AAL = jsonschema_rs.validator_for(json.loads(files(__package__).joinpath("aal_schema.json").read_text()))
LONE_SURROGATE = re.compile("[\ud800-\udfff]")


def now() -> datetime:
    return whole_milliseconds(datetime.now(UTC))


def whole_milliseconds(value: datetime) -> datetime:
    """Browsers count in milliseconds. More digits here would change a date on its way back."""
    return value.replace(microsecond=value.microsecond // 1000 * 1000)


def iso(value: datetime) -> str:
    return value.astimezone(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def storable_text(value: str) -> str:
    if "\0" in value or LONE_SURROGATE.search(value):
        raise ValueError("contains a character that cannot be stored")
    return value


def storable_json(value: dict[str, Any]) -> dict[str, Any]:
    try:
        json.dumps(value, allow_nan=False)
        # Answers can only nest so deep, and put a record inside a list inside a workspace.
        to_json([[[[[[[[value]]]]]]]])
    except (ValueError, RecursionError):
        raise ValueError("contains a value that JSON does not have, or is nested too deeply") from None
    return value


def valid_aal(value: dict[str, Any]) -> dict[str, Any]:
    """The structure must be right. Mistakes in the content are kept: the editor shows them."""
    error = next(AAL.iter_errors(value), None)
    if error is not None:
        path = "/".join(str(part) for part in error.instance_path) or "document"
        raise ValueError(f"not a valid AAL document at {path[:200]} ({error.kind.name})")
    return value


Id = Annotated[str, Field(min_length=1, max_length=200), AfterValidator(storable_text)]
Name = Annotated[str, Field(max_length=1000), AfterValidator(storable_text)]
Date = Annotated[AwareDatetime, AfterValidator(whole_milliseconds), PlainSerializer(iso, when_used="json")]
JsonObject = Annotated[dict[str, Any], AfterValidator(storable_json)]
AalDocument = Annotated[JsonObject, AfterValidator(valid_aal)]


class Model(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, validate_by_name=True, from_attributes=True)


class Learning(Model):
    hint_seen: bool
    done: list[Annotated[str, Field(pattern=r"^[a-z0-9-]{1,100}$")]] = Field(max_length=500)


class UserOut(Model):
    id: str
    name: str
    avatar_url: str | None
    provider: str | None
    learning: Learning


class ProviderOut(Model):
    id: str
    label: str


class SessionOut(Model):
    user: UserOut | None
    providers: list[ProviderOut]


class Project(Model):
    id: Id
    name: Name
    archived: bool
    view: JsonObject | None = None
    created_at: Date
    updated_at: Date


class Architecture(Model):
    id: Id
    project_id: Id
    name: Name
    aal: AalDocument
    created_at: Date
    updated_at: Date


class Version(Model):
    id: Id
    architecture_id: Id
    label: Name
    aal: AalDocument
    created_at: Date


class SimulationRun(Model):
    id: Id
    architecture_id: Id
    label: Name
    config: JsonObject
    summary: JsonObject
    created_at: Date


class Workspace(Model):
    projects: list[Project]
    architectures: list[Architecture]
    versions: list[Version]
    simulation_runs: list[SimulationRun]


# --- Answers. Stored records were checked on the way in, so they are not checked again. ---


class ProjectOut(Model):
    id: str
    name: str
    archived: bool
    view: dict[str, Any] | None
    created_at: Date
    updated_at: Date


class ArchitectureOut(Model):
    id: str
    project_id: str
    name: str
    aal: dict[str, Any]
    revision: int
    created_at: Date
    updated_at: Date


class VersionOut(Model):
    id: str
    architecture_id: str
    label: str
    aal: dict[str, Any]
    created_at: Date


class SimulationRunOut(Model):
    id: str
    architecture_id: str
    label: str
    config: dict[str, Any]
    summary: dict[str, Any]
    created_at: Date


class WorkspaceOut(Model):
    projects: list[ProjectOut]
    architectures: list[ArchitectureOut]
    versions: list[VersionOut]
    simulation_runs: list[SimulationRunOut]


# --- Requests ---


class CreateProject(Model):
    id: Id
    name: Name


class ChangeProject(Model):
    name: Name | None = None
    archived: bool | None = None


class SaveView(Model):
    view: JsonObject


class CreateArchitecture(Model):
    id: Id
    project_id: Id
    name: Name
    aal: AalDocument


class RenameArchitecture(Model):
    name: Name


class SaveDocument(Model):
    aal: AalDocument
    base_revision: int = Field(ge=1, le=2**31 - 1)


class CreateVersion(Model):
    id: Id
    label: Name


class RestoreVersion(Model):
    base_revision: int = Field(ge=1, le=2**31 - 1)


class CreateRun(Model):
    id: Id
    label: Name
    config: JsonObject
    summary: JsonObject
