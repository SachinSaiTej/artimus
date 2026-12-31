"""Everything that differs between environments, read from ARTIMUS_* variables."""

from pydantic import Field, PostgresDsn
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="ARTIMUS_")

    database_url: PostgresDsn
    database_pool_size: int = Field(default=10, ge=1)
    # Web pages allowed to change data. A browser always says which page a change comes from.
    allowed_origins: list[str] = ["http://localhost:5173", "http://127.0.0.1:5173"]
    max_body_bytes: int = Field(default=50 * 1024 * 1024, ge=1)
    log_level: str = "INFO"
