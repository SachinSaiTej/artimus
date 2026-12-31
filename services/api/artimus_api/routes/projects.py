from collections.abc import Sequence
from typing import Annotated

from fastapi import APIRouter, Query
from sqlalchemy import select

from .. import tables
from ..database import Database
from ..errors import not_found
from ..schemas import ArchitectureOut, ChangeProject, CreateProject, Id, ProjectOut, SaveView, now
from ..sessions import CurrentUser

router = APIRouter(prefix="/projects")


def require_project(db: Database, user: tables.User, project_id: str, change: bool = False) -> tables.Project:
    project = db.get(tables.Project, (user.id, project_id), with_for_update=change)
    if project is None:
        raise not_found("Project")
    return project


@router.get("", response_model=list[ProjectOut])
def list_projects(
    db: Database, user: CurrentUser, include_archived: Annotated[bool, Query(alias="includeArchived")] = False
) -> Sequence[object]:
    query = select(tables.Project).where(tables.Project.user_id == user.id)
    if not include_archived:
        query = query.where(tables.Project.archived.is_(False))
    return db.scalars(query.order_by(tables.Project.updated_at.desc(), tables.Project.id)).all()


@router.post("", status_code=201, response_model=ProjectOut)
def create_project(body: CreateProject, db: Database, user: CurrentUser) -> object:
    created = now()
    project = tables.Project(
        user_id=user.id, id=body.id, name=body.name, archived=False, view=None, created_at=created, updated_at=created
    )
    db.add(project)
    return project


@router.get("/{project_id}", response_model=ProjectOut)
def get_project(project_id: Id, db: Database, user: CurrentUser) -> object:
    return require_project(db, user, project_id)


@router.patch("/{project_id}", response_model=ProjectOut)
def change_project(project_id: Id, body: ChangeProject, db: Database, user: CurrentUser) -> object:
    project = require_project(db, user, project_id, change=True)
    if body.name is not None:
        project.name = body.name
    if body.archived is not None:
        project.archived = body.archived
    project.updated_at = now()
    return project


@router.put("/{project_id}/view", response_model=ProjectOut)
def save_view(project_id: Id, body: SaveView, db: Database, user: CurrentUser) -> object:
    """How the project view is arranged. Not an edit, so the date stays."""
    project = require_project(db, user, project_id, change=True)
    project.view = body.view
    return project


@router.delete("/{project_id}", status_code=204)
def delete_project(project_id: Id, db: Database, user: CurrentUser) -> None:
    """Its designs, their snapshots, and their runs go with it."""
    db.delete(require_project(db, user, project_id, change=True))


@router.get("/{project_id}/architectures", response_model=list[ArchitectureOut])
def list_architectures(project_id: Id, db: Database, user: CurrentUser) -> Sequence[object]:
    return db.scalars(
        select(tables.Architecture)
        .where(tables.Architecture.user_id == user.id, tables.Architecture.project_id == project_id)
        .order_by(tables.Architecture.updated_at.desc(), tables.Architecture.id)
    ).all()
