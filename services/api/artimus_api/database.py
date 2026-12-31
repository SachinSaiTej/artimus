from collections.abc import Iterator
from typing import Annotated

from fastapi import Depends, Request
from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import Session

from .settings import Settings


def make_engine(settings: Settings) -> Engine:
    return create_engine(
        str(settings.database_url),
        pool_size=settings.database_pool_size,
        max_overflow=0,
        pool_timeout=5,
        pool_pre_ping=True,
        hide_parameters=True,
        connect_args={"connect_timeout": 5, "options": "-c statement_timeout=15000"},
    )


def transaction(request: Request) -> Iterator[Session]:
    """One transaction per request: saved before the answer goes out, undone after any error."""
    with Session(request.app.state.engine, expire_on_commit=False) as session, session.begin():
        yield session


# "function": committed before the answer is sent, so "saved" is never said too early.
Database = Annotated[Session, Depends(transaction, scope="function")]
