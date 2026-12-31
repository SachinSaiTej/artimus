"""Google and GitHub: where to send people, and how to learn who they are afterwards."""

from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

import httpx
from authlib.common.errors import AuthlibBaseError
from authlib.integrations.httpx_client import OAuth2Client

from .settings import Settings


class ProviderError(Exception):
    """The provider did not say who this is. Its answer may hold tokens, so it is not part of the message."""


@dataclass(frozen=True)
class Profile:
    subject: str
    name: str
    avatar_url: str | None


@dataclass(frozen=True)
class Provider:
    id: str
    label: str
    client_id: str
    client_secret: str
    authorize_url: str
    token_url: str
    profile_url: str
    # As little as possible: a name and a photo. No email address, no repositories.
    scope: str
    read_profile: Callable[[dict[str, Any]], Profile]

    def _client(self, redirect_uri: str) -> OAuth2Client:
        return OAuth2Client(
            self.client_id,
            self.client_secret,
            scope=self.scope,
            redirect_uri=redirect_uri,
            code_challenge_method="S256",
            timeout=10,
        )

    def authorization_url(self, redirect_uri: str, state: str, verifier: str) -> str:
        with self._client(redirect_uri) as client:
            url, _ = client.create_authorization_url(self.authorize_url, state=state, code_verifier=verifier)
        return str(url)

    def profile(self, redirect_uri: str, code: str, verifier: str) -> Profile:
        try:
            with self._client(redirect_uri) as client:
                client.fetch_token(
                    self.token_url, code=code, code_verifier=verifier, headers={"Accept": "application/json"}
                )
                response = client.get(self.profile_url)
                response.raise_for_status()
                return self.read_profile(response.json())
        except (AuthlibBaseError, httpx.HTTPError, ValueError, KeyError, TypeError) as error:
            raise ProviderError(f"{self.id}: {type(error).__name__}") from None


def clean_profile(subject: object, name: object, avatar_url: object) -> Profile:
    if not isinstance(subject, str | int) or not str(subject):
        raise ValueError("no subject")
    readable = "".join(c for c in name if c.isprintable()).strip() if isinstance(name, str) else ""
    photo = avatar_url if isinstance(avatar_url, str) and avatar_url.startswith("https://") else None
    return Profile(str(subject), readable[:200] or "Someone", photo if photo and len(photo) <= 2000 else None)


def github_profile(user: dict[str, Any]) -> Profile:
    # The number, not the login: a login can be given up and taken by someone else.
    return clean_profile(user["id"], user.get("name") or user.get("login"), user.get("avatar_url"))


def google_profile(user: dict[str, Any]) -> Profile:
    return clean_profile(user["sub"], user.get("name"), user.get("picture"))


def configured_providers(settings: Settings) -> dict[str, Provider]:
    providers = []
    if settings.google_client_id and settings.google_client_secret:
        providers.append(
            Provider(
                id="google",
                label="Google",
                client_id=settings.google_client_id,
                client_secret=settings.google_client_secret.get_secret_value(),
                authorize_url="https://accounts.google.com/o/oauth2/v2/auth",
                token_url="https://oauth2.googleapis.com/token",  # noqa: S106  # an address, not a secret
                profile_url="https://openidconnect.googleapis.com/v1/userinfo",
                scope="openid profile",
                read_profile=google_profile,
            )
        )
    if settings.github_client_id and settings.github_client_secret:
        providers.append(
            Provider(
                id="github",
                label="GitHub",
                client_id=settings.github_client_id,
                client_secret=settings.github_client_secret.get_secret_value(),
                authorize_url="https://github.com/login/oauth/authorize",
                token_url="https://github.com/login/oauth/access_token",  # noqa: S106  # an address, not a secret
                profile_url="https://api.github.com/user",
                scope="",
                read_profile=github_profile,
            )
        )
    return {provider.id: provider for provider in providers}
