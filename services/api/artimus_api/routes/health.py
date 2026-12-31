import logging

from fastapi import APIRouter, Request
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from ..errors import ApiError
from ..schemas import UserOut
from ..sessions import CurrentUser

log = logging.getLogger(__name__)
router = APIRouter()


@router.get("/health")
def health(request: Request) -> dict[str, str]:
    try:
        with request.app.state.engine.connect() as connection:
            connection.execute(text("SELECT 1"))
    except SQLAlchemyError:
        log.exception("database unreachable")
        raise ApiError(503, "database_unavailable", "The database does not answer") from None
    return {"status": "ok"}


@router.get("/me", response_model=UserOut)
def me(user: CurrentUser) -> object:
    return user
