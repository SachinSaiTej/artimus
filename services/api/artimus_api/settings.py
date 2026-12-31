"""Everything that differs between environments, read from ARTIMUS_* variables."""

from functools import cached_property
from urllib.parse import urlsplit

from pydantic import Field, PostgresDsn, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="ARTIMUS_", env_ignore_empty=True)

    database_url: PostgresDsn
    database_pool_size: int = Field(default=10, ge=1)
    # The address people open. Google and GitHub send them back to it.
    public_url: str = "http://localhost:5173"
    # Other addresses of the same app, which may also change data and start a sign-in.
    allowed_origins: list[str] = ["http://127.0.0.1:5173"]
    github_client_id: str | None = None
    github_client_secret: SecretStr | None = None
    google_client_id: str | None = None
    google_client_secret: SecretStr | None = None
    max_body_bytes: int = Field(default=50 * 1024 * 1024, ge=1)
    log_level: str = "INFO"

    @field_validator("public_url")
    @classmethod
    def only_an_origin(cls, value: str) -> str:
        parts = urlsplit(value)
        if parts.scheme not in ("http", "https") or not parts.netloc or parts.path.strip("/") or parts.query:
            raise ValueError("must look like https://example.com")
        return f"{parts.scheme}://{parts.netloc}"

    @cached_property
    def origins(self) -> frozenset[str]:
        return frozenset([self.public_url, *self.allowed_origins])

    @property
    def secure_cookies(self) -> bool:
        return self.public_url.startswith("https://")
