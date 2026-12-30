"""Who is asking. The cookie holds a random token; the database only knows its hash."""

import hashlib
import secrets
from datetime import timedelta
from typing import Annotated

from fastapi import Cookie, Depends
from sqlalchemy import select

from . import tables
from .database import Database
from .errors import ApiError
from .schemas import now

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


def signed_in_user(db: Database, token: Annotated[str | None, Cookie(alias=COOKIE)] = None) -> tables.User:
    user = None
    if token:
        user = db.scalar(
            select(tables.User)
            .join(tables.Session, tables.Session.user_id == tables.User.id)
            .where(tables.Session.token_hash == hash_token(token), tables.Session.expires_at > now())
        )
    if user is None:
        raise ApiError(401, "not_signed_in", "Sign in first")
    return user


CurrentUser = Annotated[tables.User, Depends(signed_in_user, scope="function")]
