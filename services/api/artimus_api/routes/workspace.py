"""Everything at once: copying a browser's designs into the account, and downloading them again."""

from collections.abc import Sequence

from fastapi import APIRouter
from sqlalchemy import select

from .. import tables
from ..database import Database
from ..schemas import Model, Workspace, WorkspaceOut
from ..sessions import CurrentUser

router = APIRouter(prefix="/workspace")


@router.get("", response_model=WorkspaceOut)
def read_workspace(db: Database, user: CurrentUser) -> object:
    def all_of[T: tables.Project | tables.Architecture | tables.Version | tables.SimulationRun](
        table: type[T],
    ) -> list[T]:
        return list(db.scalars(select(table).where(table.user_id == user.id).order_by(table.id)))

    return {
        "projects": all_of(tables.Project),
        "architectures": all_of(tables.Architecture),
        "versions": all_of(tables.Version),
        "simulation_runs": all_of(tables.SimulationRun),
    }


@router.post("", status_code=204)
def add_to_workspace(body: Workspace, db: Database, user: CurrentUser) -> None:
    """All or nothing, and nothing is replaced: a taken id refuses the whole request."""

    def add(table: type[tables.Base], items: Sequence[Model], **extra: object) -> None:
        db.add_all(table(user_id=user.id, **extra, **item.model_dump()) for item in items)
        db.flush()

    add(tables.Project, body.projects)
    add(tables.Architecture, body.architectures, revision=1)
    add(tables.Version, body.versions)
    add(tables.SimulationRun, body.simulation_runs)
