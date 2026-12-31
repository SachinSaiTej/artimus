"""Every error has the same shape: {"error": {"code", "message", ...}}."""

import logging
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from psycopg.errors import ForeignKeyViolation, UniqueViolation
from sqlalchemy.exc import IntegrityError, OperationalError
from sqlalchemy.exc import TimeoutError as PoolTimeout
from starlette.exceptions import HTTPException

log = logging.getLogger(__name__)


class ApiError(Exception):
    def __init__(self, status: int, code: str, message: str, **details: Any) -> None:
        super().__init__(message)
        self.status = status
        self.body = {"code": code, "message": message, **details}


def not_found(entity: str) -> ApiError:
    return ApiError(404, "not_found", f"{entity} not found")


def answer(status: int, body: dict[str, Any], headers: Any = None) -> JSONResponse:
    return JSONResponse({"error": body}, status_code=status, headers=headers)


def add_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(ApiError)
    def api_error(_: Request, error: ApiError) -> JSONResponse:
        return answer(error.status, error.body)

    @app.exception_handler(HTTPException)
    def http_error(_: Request, error: HTTPException) -> JSONResponse:
        return answer(error.status_code, {"code": "http_error", "message": str(error.detail)}, error.headers)

    @app.exception_handler(RequestValidationError)
    def invalid(_: Request, error: RequestValidationError) -> JSONResponse:
        # Without the input: it would send a whole design back, and into logs on the way.
        issues = [{"path": ".".join(str(p) for p in e["loc"])[:300], "message": e["msg"]} for e in error.errors()[:20]]
        return answer(422, {"code": "invalid_request", "message": "The request is not valid", "issues": issues})

    @app.exception_handler(IntegrityError)
    def integrity(_: Request, error: IntegrityError) -> JSONResponse:
        if isinstance(error.orig, UniqueViolation):
            return answer(409, {"code": "id_taken", "message": "Something with this id already exists"})
        if isinstance(error.orig, ForeignKeyViolation):
            return answer(422, {"code": "missing_parent", "message": "Belongs to something that does not exist"})
        raise error

    @app.exception_handler(OperationalError)
    @app.exception_handler(PoolTimeout)
    def no_database(_: Request, error: Exception) -> JSONResponse:
        log.error("database unavailable", exc_info=error)
        return answer(503, {"code": "database_unavailable", "message": "The database does not answer"})

    @app.exception_handler(Exception)
    def unexpected(_: Request, __: Exception) -> JSONResponse:
        return answer(500, {"code": "internal_error", "message": "Something went wrong on the server"})
