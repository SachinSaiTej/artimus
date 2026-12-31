"""
Signing in with Google or GitHub (OAuth 2, authorization code with PKCE).

`start` puts a random state and the PKCE verifier in a cookie and sends the browser to the
provider. `callback` accepts the answer only from a browser that has that cookie.
"""

import json
import logging
import secrets
import uuid
from typing import Annotated
from urllib.parse import urlencode

from fastapi import APIRouter, Cookie, Query, Request, Response
from fastapi.responses import RedirectResponse
from sqlalchemy import delete, func, select

from .. import tables
from ..database import Database
from ..errors import not_found
from ..providers import Profile, Provider, ProviderError
from ..schemas import now
from ..sessions import COOKIE, end_session, set_session_cookie, start_session
from ..settings import Settings

log = logging.getLogger(__name__)
router = APIRouter(prefix="/auth")

SIGN_IN_COOKIE = "artimus_sign_in"
SIGN_IN_PATH = "/api/auth"
SIGN_IN_SECONDS = 600


def find_provider(request: Request, provider_id: str) -> Provider:
    provider: Provider | None = request.app.state.providers.get(provider_id)
    if provider is None:
        raise not_found("Provider")
    return provider


def callback_url(settings: Settings, provider: Provider) -> str:
    return f"{settings.public_url}/api/auth/{provider.id}/callback"


@router.get("/{provider_id}/start")
def start(request: Request, provider_id: str, origin: str | None = None) -> RedirectResponse:
    """`origin`: the address of the app the browser is on, to come back to."""
    settings: Settings = request.app.state.settings
    provider = find_provider(request, provider_id)
    home = origin if origin is not None and origin in settings.origins else settings.public_url
    state = f"{secrets.token_urlsafe(32)}.{home}"
    verifier = secrets.token_urlsafe(48)
    response = RedirectResponse(provider.authorization_url(callback_url(settings, provider), state, verifier), 302)
    response.set_cookie(
        SIGN_IN_COOKIE,
        json.dumps({"provider": provider.id, "state": state, "verifier": verifier}).encode().hex(),
        max_age=SIGN_IN_SECONDS,
        path=SIGN_IN_PATH,
        httponly=True,
        secure=settings.secure_cookies,
        samesite="lax",
    )
    return response


def back_to_app(settings: Settings, home: str, result: str) -> RedirectResponse:
    response = RedirectResponse(f"{home}/?{urlencode({'signIn': result})}", 302)
    response.delete_cookie(SIGN_IN_COOKIE, path=SIGN_IN_PATH, httponly=True, secure=settings.secure_cookies)
    return response


@router.get("/{provider_id}/callback")
def callback(
    request: Request,
    provider_id: str,
    db: Database,
    state: str = "",
    code: str | None = None,
    error: str | None = None,
    forwarded: Annotated[bool, Query()] = False,
    pending: Annotated[str | None, Cookie(alias=SIGN_IN_COOKIE)] = None,
    old_token: Annotated[str | None, Cookie(alias=COOKIE)] = None,
) -> Response:
    settings: Settings = request.app.state.settings
    provider = find_provider(request, provider_id)
    home = state.partition(".")[2]
    if home not in settings.origins:
        home = settings.public_url

    expected = read_pending(pending)
    if expected is None and home != settings.public_url and not forwarded:
        # Started on another address of the app, such as 127.0.0.1 instead of localhost. The cookie is
        # there, so the answer has to go there as well. It is worth nothing without that cookie.
        answer = {"state": state, "forwarded": "true"} | ({"code": code} if code else {"error": error or "none"})
        return RedirectResponse(f"{home}{SIGN_IN_PATH}/{provider.id}/callback?{urlencode(answer)}", 302)

    if (
        expected is None
        or expected["provider"] != provider.id
        or not secrets.compare_digest(expected["state"].encode(), state.encode())
    ):
        log.warning("sign-in refused: it was not started in this browser, or too long ago")
        return back_to_app(settings, home, "expired")
    if code is None:
        return back_to_app(settings, home, "cancelled" if error == "access_denied" else "failed")

    try:
        profile = provider.profile(callback_url(settings, provider), code, expected["verifier"])
    except ProviderError as failure:
        log.warning("sign-in failed at the provider", extra={"fields": {"reason": str(failure)}})
        return back_to_app(settings, home, "failed")

    end_session(db, old_token)
    user_id = find_or_create_user(db, provider.id, profile)
    response = back_to_app(settings, home, "ok")
    set_session_cookie(response, settings, start_session(db, user_id))
    return response


def read_pending(cookie: str | None) -> dict[str, str] | None:
    try:
        value = json.loads(bytes.fromhex(cookie or ""))
        return {key: str(value[key]) for key in ("provider", "state", "verifier")}
    except (ValueError, KeyError, TypeError):
        return None


def find_or_create_user(db: Database, provider_id: str, profile: Profile) -> str:
    """
    One account per provider and person. Accounts are not joined by email address: whoever
    controls an address at one provider would get into the account made with the other.
    """
    # Two first sign-ins at the same moment wait for each other.
    db.execute(select(func.pg_advisory_xact_lock(func.hashtextextended(f"{provider_id}:{profile.subject}", 0))))
    identity = db.get(tables.Identity, (provider_id, profile.subject))
    if identity is None:
        user = tables.User(
            id=f"user_{uuid.uuid4()}",
            name=profile.name,
            avatar_url=profile.avatar_url,
            hint_seen=False,
            guides_done=[],
            created_at=now(),
        )
        db.add(user)
        db.flush()
        db.add(tables.Identity(provider=provider_id, subject=profile.subject, user_id=user.id))
        return user.id
    user = db.get_one(tables.User, identity.user_id)
    user.name = profile.name
    user.avatar_url = profile.avatar_url
    db.execute(delete(tables.Session).where(tables.Session.user_id == user.id, tables.Session.expires_at <= now()))
    return user.id


@router.post("/sign-out", status_code=204)
def sign_out(
    request: Request, response: Response, db: Database, token: Annotated[str | None, Cookie(alias=COOKIE)] = None
) -> None:
    end_session(db, token)
    response.delete_cookie(COOKIE, path="/", httponly=True, secure=request.app.state.settings.secure_cookies)
