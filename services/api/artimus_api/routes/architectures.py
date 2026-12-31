from collections.abc import Sequence

from fastapi import APIRouter
from sqlalchemy import delete, select

from .. import tables
from ..database import Database
from ..errors import ApiError, not_found
from ..schemas import (
    ArchitectureOut,
    CreateArchitecture,
    CreateRun,
    CreateVersion,
    Id,
    RenameArchitecture,
    RestoreVersion,
    SaveDocument,
    SimulationRunOut,
    VersionOut,
    now,
)
from ..sessions import CurrentUser
from .projects import require_project

router = APIRouter()


def require_architecture(
    db: Database, user: tables.User, architecture_id: str, change: bool = False
) -> tables.Architecture:
    architecture = db.get(tables.Architecture, (user.id, architecture_id), with_for_update=change)
    if architecture is None:
        raise not_found("Architecture")
    return architecture


def require_revision(db: Database, user: tables.User, architecture_id: str, base_revision: int) -> tables.Architecture:
    architecture = require_architecture(db, user, architecture_id, change=True)
    if architecture.revision != base_revision:
        raise ApiError(
            409, "changed_elsewhere", "This design was changed somewhere else", revision=architecture.revision
        )
    return architecture


@router.post("/architectures", status_code=201, response_model=ArchitectureOut)
def create_architecture(body: CreateArchitecture, db: Database, user: CurrentUser) -> object:
    require_project(db, user, body.project_id)
    created = now()
    architecture = tables.Architecture(
        user_id=user.id,
        id=body.id,
        project_id=body.project_id,
        name=body.name,
        aal=body.aal,
        revision=1,
        created_at=created,
        updated_at=created,
    )
    db.add(architecture)
    return architecture


@router.get("/architectures/{architecture_id}", response_model=ArchitectureOut)
def get_architecture(architecture_id: Id, db: Database, user: CurrentUser) -> object:
    return require_architecture(db, user, architecture_id)


@router.patch("/architectures/{architecture_id}", response_model=ArchitectureOut)
def rename_architecture(architecture_id: Id, body: RenameArchitecture, db: Database, user: CurrentUser) -> object:
    architecture = require_architecture(db, user, architecture_id, change=True)
    architecture.name = body.name
    architecture.updated_at = now()
    return architecture


@router.put("/architectures/{architecture_id}/document", response_model=ArchitectureOut)
def save_document(architecture_id: Id, body: SaveDocument, db: Database, user: CurrentUser) -> object:
    """Refused when the design was changed elsewhere since `baseRevision`, so nothing is overwritten unseen."""
    architecture = require_revision(db, user, architecture_id, body.base_revision)
    architecture.aal = body.aal
    architecture.revision += 1
    architecture.updated_at = now()
    return architecture


@router.delete("/architectures/{architecture_id}", status_code=204)
def delete_architecture(architecture_id: Id, db: Database, user: CurrentUser) -> None:
    """Its snapshots and runs go with it."""
    db.delete(require_architecture(db, user, architecture_id, change=True))


# --- Snapshots ---


@router.get("/architectures/{architecture_id}/versions", response_model=list[VersionOut])
def list_versions(architecture_id: Id, db: Database, user: CurrentUser) -> Sequence[object]:
    return db.scalars(
        select(tables.Version)
        .where(tables.Version.user_id == user.id, tables.Version.architecture_id == architecture_id)
        .order_by(tables.Version.created_at.desc(), tables.Version.id)
    ).all()


@router.post("/architectures/{architecture_id}/versions", status_code=201, response_model=VersionOut)
def create_version(architecture_id: Id, body: CreateVersion, db: Database, user: CurrentUser) -> object:
    architecture = require_architecture(db, user, architecture_id, change=True)
    version = tables.Version(
        user_id=user.id,
        id=body.id,
        architecture_id=architecture.id,
        label=body.label,
        aal=architecture.aal,
        created_at=now(),
    )
    db.add(version)
    return version


@router.post("/versions/{version_id}/restore", response_model=ArchitectureOut)
def restore_version(version_id: Id, body: RestoreVersion, db: Database, user: CurrentUser) -> object:
    version = db.get(tables.Version, (user.id, version_id))
    if version is None:
        raise not_found("Snapshot")
    architecture = require_revision(db, user, version.architecture_id, body.base_revision)
    architecture.aal = version.aal
    architecture.revision += 1
    architecture.updated_at = now()
    return architecture


# --- Simulation runs ---


@router.get("/architectures/{architecture_id}/runs", response_model=list[SimulationRunOut])
def list_runs(architecture_id: Id, db: Database, user: CurrentUser) -> Sequence[object]:
    return db.scalars(
        select(tables.SimulationRun)
        .where(tables.SimulationRun.user_id == user.id, tables.SimulationRun.architecture_id == architecture_id)
        .order_by(tables.SimulationRun.created_at.desc(), tables.SimulationRun.id)
    ).all()


@router.post("/architectures/{architecture_id}/runs", status_code=201, response_model=SimulationRunOut)
def save_run(architecture_id: Id, body: CreateRun, db: Database, user: CurrentUser) -> object:
    require_architecture(db, user, architecture_id)
    run = tables.SimulationRun(
        user_id=user.id,
        id=body.id,
        architecture_id=architecture_id,
        label=body.label,
        config=body.config,
        summary=body.summary,
        created_at=now(),
    )
    db.add(run)
    return run


@router.delete("/architectures/{architecture_id}/runs", status_code=204)
def clear_runs(architecture_id: Id, db: Database, user: CurrentUser) -> None:
    db.execute(
        delete(tables.SimulationRun).where(
            tables.SimulationRun.user_id == user.id, tables.SimulationRun.architecture_id == architecture_id
        )
    )


@router.delete("/runs/{run_id}", status_code=204)
def delete_run(run_id: Id, db: Database, user: CurrentUser) -> None:
    """Already gone is fine, as in the browser."""
    db.execute(
        delete(tables.SimulationRun).where(tables.SimulationRun.user_id == user.id, tables.SimulationRun.id == run_id)
    )
