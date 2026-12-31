"""Tests run against a real PostgreSQL, in a database of their own that is dropped afterwards."""

import os
import uuid
from collections.abc import Callable, Iterator
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, make_url, text
from sqlalchemy.orm import Session

from artimus_api import tables
from artimus_api.main import create_app
from artimus_api.schemas import now
from artimus_api.sessions import COOKIE, start_session
from artimus_api.settings import Settings

API = Path(__file__).parent.parent
# The database of compose.yaml unless told otherwise.
SERVER = make_url(
    os.environ.get("ARTIMUS_TEST_DATABASE_URL", "postgresql+psycopg://artimus:local-only@127.0.0.1:54329/artimus")
)


@pytest.fixture(scope="session")
def settings() -> Iterator[Settings]:
    name = f"artimus_test_{uuid.uuid4().hex}"
    admin = create_engine(SERVER, isolation_level="AUTOCOMMIT")
    with admin.connect() as connection:
        connection.execute(text(f"CREATE DATABASE {name}"))
    url = SERVER.set(database=name).render_as_string(hide_password=False)
    settings = Settings(database_url=url, max_body_bytes=2 * 1024 * 1024)  # type: ignore[arg-type]
    try:
        yield settings
    finally:
        with admin.connect() as connection:
            connection.execute(text(f"DROP DATABASE {name} WITH (FORCE)"))
        admin.dispose()


@pytest.fixture(scope="session")
def alembic_config(settings: Settings) -> Config:
    config = Config(API / "alembic.ini")
    config.attributes["settings"] = settings
    command.upgrade(config, "head")
    return config


@pytest.fixture(scope="session")
def app(settings: Settings, alembic_config: Config):
    return create_app(settings)


@pytest.fixture
def anonymous(app) -> TestClient:
    return TestClient(app)


@pytest.fixture
def sign_in(app) -> Callable[[], TestClient]:
    """A new user each time, signed in."""

    def make() -> TestClient:
        with Session(app.state.engine) as db, db.begin():
            user = tables.User(
                id=f"user_{uuid.uuid4().hex}",
                name="Someone",
                avatar_url=None,
                hint_seen=False,
                guides_done=[],
                created_at=now(),
            )
            db.add(user)
            db.flush()
            token = start_session(db, user.id)
        return TestClient(app, cookies={COOKIE: token})

    return make


@pytest.fixture
def client(sign_in: Callable[[], TestClient]) -> TestClient:
    return sign_in()
