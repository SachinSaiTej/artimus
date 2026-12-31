"""Who is asking. The cookie holds a random token; the database only knows its hash."""

import hashlib
import secrets
from datetime import timedelta
from typing import Annotated

from fastapi import Cookie, Depends, Header, Response
from sqlalchemy import delete, select

from . import tables
from .database import Database
from .errors import ApiError
from .schemas import now
from .settings import Settings

COOKIE = "artimus_session"
LIFETIME = timedelta(days=30)


def hash_token(token: str) -> bytes:
    return hashlib.sha256(token.encode()).digest()


def start_session(db: Database, user_id: str) -> str:
    token = secrets.token_urlsafe(32)
    created = now()
    db.add(
        tables.Session(token_hash=hash_token(token), user_id=user_id, created_at=created, expires_at=created + LIFETIME)
    )
    return token


def end_session(db: Database, token: str | None) -> None:
    if token:
        db.execute(delete(tables.Session).where(tables.Session.token_hash == hash_token(token)))


def set_session_cookie(response: Response, settings: Settings, token: str) -> None:
    response.set_cookie(
        COOKIE,
        token,
        max_age=int(LIFETIME.total_seconds()),
        path="/",
        httponly=True,
        secure=settings.secure_cookies,
        samesite="lax",
    )


def find_user(db: Database, token: str | None) -> tables.User | None:
    if not token:
        return None
    return db.scalar(
        select(tables.User)
        .join(tables.Session, tables.Session.user_id == tables.User.id)
        .where(tables.Session.token_hash == hash_token(token), tables.Session.expires_at > now())
    )


def signed_in_user(
    db: Database,
    token: Annotated[str | None, Cookie(alias=COOKIE)] = None,
    expected: Annotated[str | None, Header(alias="X-Artimus-User")] = None,
) -> tables.User:
    """`expected`: who the page belongs to. Someone else may have signed in from another tab since it was opened."""
    user = find_user(db, token)
    if user is None or (expected is not None and expected != user.id):
        raise ApiError(401, "not_signed_in", "Sign in first")
    return user


CurrentUser = Annotated[tables.User, Depends(signed_in_user, scope="function")]
