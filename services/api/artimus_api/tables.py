"""
The database. Everything a user owns has the user in its primary key and in its foreign
keys: one user's record cannot point at another's, and restoring the same backup into two
accounts does not clash.

Documents are `json`, not `jsonb`: nothing searches inside them, and `jsonb` would reorder
their keys, so a design would not come back the way it was saved.
"""

from datetime import datetime
from typing import Any, ClassVar

from sqlalchemy import JSON, DateTime, ForeignKey, ForeignKeyConstraint, Index, LargeBinary, Text
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

type Json = dict[str, Any]


class Base(DeclarativeBase):
    type_annotation_map: ClassVar = {datetime: DateTime(timezone=True), str: Text, Json: JSON(none_as_null=True)}


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(primary_key=True)
    name: Mapped[str]
    avatar_url: Mapped[str | None]
    hint_seen: Mapped[bool]
    guides_done: Mapped[list[str]] = mapped_column(JSON)
    created_at: Mapped[datetime]


class Identity(Base):
    """Who someone is at Google or GitHub."""

    __tablename__ = "identities"

    provider: Mapped[str] = mapped_column(primary_key=True)
    subject: Mapped[str] = mapped_column(primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)


class Session(Base):
    __tablename__ = "sessions"

    # Only the hash: someone who reads the database cannot sign in with it.
    token_hash: Mapped[bytes] = mapped_column(LargeBinary, primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    created_at: Mapped[datetime]
    expires_at: Mapped[datetime]


class Project(Base):
    __tablename__ = "projects"

    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    id: Mapped[str] = mapped_column(primary_key=True)
    name: Mapped[str]
    archived: Mapped[bool]
    view: Mapped[Json | None]
    created_at: Mapped[datetime]
    updated_at: Mapped[datetime]


class Architecture(Base):
    __tablename__ = "architectures"
    __table_args__ = (
        ForeignKeyConstraint(["user_id", "project_id"], ["projects.user_id", "projects.id"], ondelete="CASCADE"),
        Index("ix_architectures_project", "user_id", "project_id"),
    )

    user_id: Mapped[str] = mapped_column(primary_key=True)
    id: Mapped[str] = mapped_column(primary_key=True)
    project_id: Mapped[str]
    name: Mapped[str]
    aal: Mapped[Json]
    # Goes up with every change of `aal`. A save names the revision it started from.
    revision: Mapped[int]
    created_at: Mapped[datetime]
    updated_at: Mapped[datetime]


class Version(Base):
    __tablename__ = "versions"
    __table_args__ = (
        ForeignKeyConstraint(
            ["user_id", "architecture_id"], ["architectures.user_id", "architectures.id"], ondelete="CASCADE"
        ),
        Index("ix_versions_architecture", "user_id", "architecture_id"),
    )

    user_id: Mapped[str] = mapped_column(primary_key=True)
    id: Mapped[str] = mapped_column(primary_key=True)
    architecture_id: Mapped[str]
    label: Mapped[str]
    aal: Mapped[Json]
    created_at: Mapped[datetime]


class SimulationRun(Base):
    __tablename__ = "simulation_runs"
    __table_args__ = (
        ForeignKeyConstraint(
            ["user_id", "architecture_id"], ["architectures.user_id", "architectures.id"], ondelete="CASCADE"
        ),
        Index("ix_simulation_runs_architecture", "user_id", "architecture_id"),
    )

    user_id: Mapped[str] = mapped_column(primary_key=True)
    id: Mapped[str] = mapped_column(primary_key=True)
    architecture_id: Mapped[str]
    label: Mapped[str]
    config: Mapped[Json]
    summary: Mapped[Json]
    created_at: Mapped[datetime]
