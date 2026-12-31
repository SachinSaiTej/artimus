"""
The real server for tests of the app, with an empty database of its own and a provider that lets
everyone in. `POST /next-user {"id", "name"}` on the provider's port says who signs in next.
Run by apps/web/playwright.account.config.ts: python -m tests.serve <port> <provider port> <address of the app>
"""

import signal
import sys
import uuid

import uvicorn
from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, text

from artimus_api.main import create_app
from artimus_api.settings import Settings

from .conftest import API, SERVER
from .fake_provider import running


def main(port: int, provider_port: int, app_url: str) -> None:
    name = f"artimus_test_{uuid.uuid4().hex}"
    admin = create_engine(SERVER, isolation_level="AUTOCOMMIT")
    with admin.connect() as connection:
        connection.execute(text(f"CREATE DATABASE {name}"))
    try:
        url = SERVER.set(database=name).render_as_string(hide_password=False)
        settings = Settings(database_url=url, public_url=app_url, allowed_origins=[])  # type: ignore[arg-type]
        config = Config(API / "alembic.ini")
        config.attributes["settings"] = settings
        command.upgrade(config, "head")
        with running(provider_port) as fake:
            app = create_app(settings)
            app.state.providers = fake.providers()
            uvicorn.run(app, host="127.0.0.1", port=port, access_log=False)
    finally:
        with admin.connect() as connection:
            connection.execute(text(f"DROP DATABASE {name} WITH (FORCE)"))


if __name__ == "__main__":
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
    main(int(sys.argv[1]), int(sys.argv[2]), sys.argv[3])
