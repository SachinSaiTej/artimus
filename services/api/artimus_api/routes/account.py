"""The signed-in user, and what belongs to the account besides designs."""

from typing import Annotated

from fastapi import APIRouter, Cookie, Request, Response
from sqlalchemy import select

from .. import tables
from ..database import Database
from ..schemas import Learning, SessionOut
from ..sessions import COOKIE, CurrentUser, find_user

router = APIRouter()


@router.get("/session", response_model=SessionOut)
def session(
    request: Request, db: Database, token: Annotated[str | None, Cookie(alias=COOKIE)] = None
) -> dict[str, object]:
    """Who is signed in, if anyone, and how to sign in. Never an error, so the app can ask on every start."""
    providers = [{"id": p.id, "label": p.label} for p in request.app.state.providers.values()]
    user = find_user(db, token)
    if user is None:
        return {"user": None, "providers": providers}
    provider = db.scalar(select(tables.Identity.provider).where(tables.Identity.user_id == user.id).limit(1))
    return {
        "user": {
            "id": user.id,
            "name": user.name,
            "avatar_url": user.avatar_url,
            "provider": provider,
            "learning": {"hint_seen": user.hint_seen, "done": user.guides_done},
        },
        "providers": providers,
    }


@router.put("/me/learning", response_model=Learning)
def save_learning(body: Learning, db: Database, user: CurrentUser) -> dict[str, object]:
    """Adds to what is there: finished examples of two computers add up, and nothing is ever unseen."""
    stored = db.get_one(tables.User, user.id, with_for_update=True, populate_existing=True)
    stored.hint_seen = stored.hint_seen or body.hint_seen
    stored.guides_done = sorted({*stored.guides_done, *body.done})[:500]
    return {"hint_seen": stored.hint_seen, "done": stored.guides_done}


@router.delete("/me", status_code=204)
def delete_account(request: Request, response: Response, db: Database, user: CurrentUser) -> None:
    """Everything the account holds goes with it, at once and for good."""
    db.delete(user)
    response.delete_cookie(COOKIE, path="/", httponly=True, secure=request.app.state.settings.secure_cookies)
