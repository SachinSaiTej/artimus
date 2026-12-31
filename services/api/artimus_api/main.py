from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from .database import make_engine
from .errors import add_error_handlers
from .logs import configure_logging
from .middleware import BodyLimit, RequestLog, SameSiteOnly
from .providers import configured_providers
from .routes import account, architectures, auth, health, projects, workspace
from .settings import Settings


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings()  # type: ignore[call-arg]  # read from the environment
    configure_logging(settings.log_level)
    engine = make_engine(settings)

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        yield
        engine.dispose()

    app = FastAPI(
        title="Artimus API", lifespan=lifespan, docs_url="/api/docs", redoc_url=None, openapi_url="/api/openapi.json"
    )
    app.state.engine = engine
    app.state.settings = settings
    app.state.providers = configured_providers(settings)
    add_error_handlers(app)
    for module in (health, auth, account, projects, architectures, workspace):
        app.include_router(module.router, prefix="/api")
    # The last one added runs first.
    app.add_middleware(BodyLimit, max_bytes=settings.max_body_bytes)
    app.add_middleware(SameSiteOnly, allowed_origins=settings.origins)
    app.add_middleware(RequestLog)
    return app
