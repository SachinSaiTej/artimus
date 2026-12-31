"""Stands in for Google and GitHub: checks the code, the PKCE proof, and the client as they do."""

import base64
import hashlib
import json
import secrets
from collections.abc import Iterator
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from urllib.parse import parse_qs, urlencode, urlsplit

from artimus_api.providers import Provider, github_profile, google_profile


class FakeProvider:
    def __init__(self) -> None:
        # Someone new in every test.
        self.user: dict = {
            "id": secrets.randbits(40),
            "login": "ada",
            "name": "Ada",
            "avatar_url": "https://example.com/ada.png",
        }
        self.codes: dict[str, dict] = {}
        self.tokens: dict[str, dict] = {}
        self.answer_with_status = 200
        self.url = ""

    def approve(self, authorize_url: str) -> str:
        """What happens after "Allow": the address the browser is sent back to."""
        asked = {k: v[0] for k, v in parse_qs(urlsplit(authorize_url).query).items()}
        assert asked["response_type"] == "code" and asked["code_challenge_method"] == "S256"
        code = secrets.token_hex(8)
        self.codes[code] = {**asked, "user": self.user}
        return f"{asked['redirect_uri']}?{urlencode({'code': code, 'state': asked['state']})}"

    def token(self, form: dict[str, str], authorization: str) -> dict:
        asked = self.codes.pop(form["code"])  # works once
        proof = base64.urlsafe_b64encode(hashlib.sha256(form["code_verifier"].encode()).digest()).rstrip(b"=").decode()
        assert proof == asked["code_challenge"]
        assert form["redirect_uri"] == asked["redirect_uri"]
        assert authorization == "Basic " + base64.b64encode(b"client:hush").decode()
        token = secrets.token_hex(8)
        self.tokens[token] = asked["user"]
        return {"access_token": token, "token_type": "bearer"}

    def providers(self) -> dict[str, Provider]:
        def make(id: str, label: str, read) -> Provider:
            urls = {f"{name}_url": f"{self.url}/{name}" for name in ("authorize", "token", "profile")}
            return Provider(id, label, "client", "hush", **urls, scope="", read_profile=read)

        return {"google": make("google", "Google", google_profile), "github": make("github", "GitHub", github_profile)}


@contextmanager
def running(port: int = 0) -> Iterator[FakeProvider]:
    fake = FakeProvider()

    class Handler(BaseHTTPRequestHandler):
        def answer(self, make) -> None:
            try:
                status, body = fake.answer_with_status, json.dumps(make()).encode()
            except (AssertionError, KeyError):
                status, body = 400, b'{"error": "invalid_grant"}'
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(body)

        def do_POST(self) -> None:
            text = self.rfile.read(int(self.headers["Content-Length"])).decode()
            if self.path == "/next-user":
                fake.user = json.loads(text)
                return self.answer(lambda: {})
            form = {k: v[0] for k, v in parse_qs(text).items()}
            self.answer(lambda: fake.token(form, self.headers.get("Authorization", "")))

        def do_GET(self) -> None:
            if self.path.startswith("/authorize"):
                self.send_response(302)
                self.send_header("Location", fake.approve(self.path))
                self.end_headers()
                return
            self.answer(lambda: fake.tokens[self.headers.get("Authorization", "").removeprefix("Bearer ")])

        def log_message(self, *_: object) -> None:
            pass

    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    fake.url = f"http://127.0.0.1:{server.server_port}"
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        yield fake
    finally:
        server.shutdown()
        server.server_close()
