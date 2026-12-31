from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import parse_qs, urlsplit

import pytest
from fastapi.testclient import TestClient

from artimus_api.main import create_app
from artimus_api.settings import Settings

from .fake_provider import FakeProvider, running
from .test_api import code, design, ok

HOME = "http://localhost:5173"
OTHER_HOME = "http://127.0.0.1:5173"


@pytest.fixture
def fake(app) -> Iterator[FakeProvider]:
    with running() as fake:
        before, app.state.providers = app.state.providers, fake.providers()
        yield fake
        app.state.providers = before


@pytest.fixture
def browser(app, fake) -> TestClient:
    return TestClient(app, base_url=HOME, follow_redirects=False)


def start(browser: TestClient, provider="github", **params) -> str:
    response = browser.get(f"/api/auth/{provider}/start", params=params)
    assert response.status_code == 302
    return response.headers["location"]


def result(response) -> str:
    assert response.status_code == 302, response.text
    return response.headers["location"]


def sign_in(browser: TestClient, fake: FakeProvider, provider="github") -> dict:
    assert result(browser.get(fake.approve(start(browser, provider)))) == f"{HOME}/?signIn=ok"
    return ok(browser.get("/api/session"))["user"]


def test_signing_in_and_out(browser, fake):
    assert ok(browser.get("/api/session"))["user"] is None
    response = browser.get(fake.approve(start(browser)))
    assert result(response) == f"{HOME}/?signIn=ok"
    cookie = next(c for c in response.headers.get_list("set-cookie") if c.startswith("artimus_session="))
    assert "HttpOnly" in cookie and "SameSite=lax" in cookie and "Path=/" in cookie

    user = ok(browser.get("/api/session"))["user"]
    assert user == {
        "id": user["id"], "name": "Ada", "avatarUrl": "https://example.com/ada.png", "provider": "github",
        "learning": {"hintSeen": False, "done": []},
    }  # fmt: skip
    ok(browser.get("/api/projects"))

    token = browser.cookies["artimus_session"]
    ok(browser.post("/api/auth/sign-out"), 204)
    assert "artimus_session" not in browser.cookies
    browser.cookies.set("artimus_session", token)  # a kept copy is worth nothing either
    assert ok(browser.get("/api/session"))["user"] is None


def test_the_same_person_gets_the_same_account(app, browser, fake):
    first = sign_in(browser, fake)
    design(browser)
    fake.user = {**fake.user, "login": "renamed", "name": "Ada L."}
    elsewhere = TestClient(app, base_url=HOME, follow_redirects=False)
    again = sign_in(elsewhere, fake)
    assert (again["id"], again["name"]) == (first["id"], "Ada L.")
    assert len(ok(elsewhere.get("/api/projects"))) == 1

    # The old login, now of someone else, and the same number at the other provider.
    number = fake.user["id"]
    fake.user = {"id": number + 1, "login": "ada"}
    assert sign_in(browser, fake)["id"] != first["id"]
    fake.user = {"sub": str(number), "name": "Ada", "email": "ada@example.com"}
    other = sign_in(browser, fake, "google")
    assert other["id"] != first["id"] and other["provider"] == "google"


def test_two_first_sign_ins_at_once_make_one_account(app, fake):
    fake.user = {"id": 77, "login": "twice"}
    browsers = [TestClient(app, base_url=HOME, follow_redirects=False) for _ in range(6)]
    with ThreadPoolExecutor(6) as pool:
        users = list(pool.map(lambda b: sign_in(b, fake)["id"], browsers))
    assert len(set(users)) == 1


def test_signing_in_again_ends_the_session_it_replaces(browser, fake):
    sign_in(browser, fake)
    old = browser.cookies["artimus_session"]
    sign_in(browser, fake)
    assert browser.cookies["artimus_session"] != old
    browser.cookies.set("artimus_session", old, domain="localhost.local", path="/")
    assert ok(browser.get("/api/session", headers={"Cookie": f"artimus_session={old}"}))["user"] is None


def test_an_answer_from_somewhere_else_is_refused(app, browser, fake):
    attacker = TestClient(app, base_url=HOME, follow_redirects=False)
    foreign = fake.approve(start(attacker))
    # The victim is made to open the attacker's answer: without a sign-in of their own, and with one.
    assert result(browser.get(foreign)) == f"{HOME}/?signIn=expired"
    start(browser)
    assert result(browser.get(foreign)) == f"{HOME}/?signIn=expired"
    # An answer of one provider does not count for the other.
    mine = fake.approve(start(browser))
    assert result(browser.get(mine.replace("/github/", "/google/"))) == f"{HOME}/?signIn=expired"
    assert ok(browser.get("/api/session"))["user"] is None


def test_an_answer_works_once(browser, fake):
    answer = fake.approve(start(browser))
    assert result(browser.get(answer)) == f"{HOME}/?signIn=ok"
    assert result(browser.get(answer)) == f"{HOME}/?signIn=expired"


def test_coming_back_to_the_address_it_started_from(app, browser, fake):
    other = TestClient(app, base_url=OTHER_HOME, follow_redirects=False)
    answer = fake.approve(start(other, origin=OTHER_HOME))
    assert answer.startswith(f"{HOME}/api/auth/github/callback")
    # The provider sends the browser to localhost, where the cookie of 127.0.0.1 is not.
    onwards = result(browser.get(answer))
    assert onwards.startswith(f"{OTHER_HOME}/api/auth/github/callback?")
    assert result(other.get(onwards)) == f"{OTHER_HOME}/?signIn=ok"
    assert ok(other.get("/api/session"))["user"]["name"] == "Ada"
    # Without the cookie it does not go round in circles.
    other.cookies.clear()
    assert result(other.get(onwards)) == f"{OTHER_HOME}/?signIn=expired"


def test_it_never_sends_anyone_to_an_unknown_address(browser, fake):
    answer = fake.approve(start(browser, origin="https://evil.example"))
    assert result(browser.get(answer)) == f"{HOME}/?signIn=ok"
    crafted = browser.get("/api/auth/github/callback", params={"code": "x", "state": "x.https://evil.example"})
    assert result(crafted) == f"{HOME}/?signIn=expired"


def test_when_the_provider_does_not_play_along(browser, fake, caplog):
    def answer(**params) -> str:
        state = parse_qs(urlsplit(start(browser)).query)["state"][0]
        return result(browser.get("/api/auth/github/callback", params={"state": state, **params}))

    assert answer(error="access_denied") == f"{HOME}/?signIn=cancelled"
    assert answer(error="server_error") == f"{HOME}/?signIn=failed"
    assert answer(code="made-up") == f"{HOME}/?signIn=failed"
    fake.answer_with_status = 500
    assert result(browser.get(fake.approve(start(browser)))) == f"{HOME}/?signIn=failed"
    fake.answer_with_status = 200
    for user in ({}, {"id": None}, []):
        fake.user = user
        assert result(browser.get(fake.approve(start(browser)))) == f"{HOME}/?signIn=failed"
    assert "hush" not in caplog.text and "made-up" not in caplog.text


def test_odd_names_and_photos(browser, fake):
    fake.user = {"id": 5, "name": "A\0da\n" + "x" * 500, "avatar_url": "javascript:alert(1)"}
    user = sign_in(browser, fake)
    assert user["name"] == ("Ada" + "x" * 500)[:200] and user["avatarUrl"] is None
    fake.user = {"id": 5, "login": "", "name": None}
    assert sign_in(browser, fake)["name"] == "Someone"


def test_learning_adds_up(client):
    def put(**body):
        return client.put("/api/me/learning", json=body)

    assert ok(put(hintSeen=True, done=["failures"])) == {"hintSeen": True, "done": ["failures"]}
    assert ok(put(hintSeen=False, done=["zoom"])) == {"hintSeen": True, "done": ["failures", "zoom"]}
    assert ok(client.get("/api/session"))["user"]["learning"] == {"hintSeen": True, "done": ["failures", "zoom"]}
    assert code(put(hintSeen=True, done=["<b>"])) == (422, "invalid_request")


def test_deleting_the_account(app, browser, fake):
    first = sign_in(browser, fake)
    design(browser)
    elsewhere = TestClient(app, base_url=HOME, follow_redirects=False)
    sign_in(elsewhere, fake)
    ok(browser.delete("/api/me"), 204)
    for one in (browser, elsewhere):
        assert ok(one.get("/api/session"))["user"] is None
    again = sign_in(browser, fake)
    assert again["id"] != first["id"]
    assert ok(browser.get("/api/projects")) == []


def test_only_providers_with_values_are_offered(settings):
    def offered(**values) -> list:
        app = create_app(settings.model_copy(update=values))
        return ok(TestClient(app).get("/api/session"))["providers"]

    assert offered() == []
    assert offered(github_client_id="x") == []
    ready = Settings(database_url=str(settings.database_url), github_client_id="x", github_client_secret="y")
    assert [p["id"] for p in ok(TestClient(create_app(ready)).get("/api/session"))["providers"]] == ["github"]


def test_empty_values_in_the_env_file_count_as_missing(monkeypatch, settings):
    monkeypatch.setenv("ARTIMUS_DATABASE_URL", str(settings.database_url))
    monkeypatch.setenv("ARTIMUS_GITHUB_CLIENT_ID", "")
    assert Settings().github_client_id is None


def test_cookies_are_for_https_only_once_online(settings):
    online = settings.model_copy(update={"public_url": "https://artimus.example"})
    app = create_app(online)
    with running() as fake:
        app.state.providers = fake.providers()
        browser = TestClient(app, base_url="https://artimus.example", follow_redirects=False)
        response = browser.get("/api/auth/github/start")
        assert "Secure" in response.headers["set-cookie"]
        response = browser.get(fake.approve(response.headers["location"]))
        assert all("Secure" in c for c in response.headers.get_list("set-cookie"))


@pytest.mark.parametrize("url", ["artimus.example", "ftp://x", "https://x/path", "https://x?y"])
def test_a_public_url_that_cannot_work_is_refused(settings, url):
    with pytest.raises(ValueError, match="must look like"):
        Settings(database_url=str(settings.database_url), public_url=url)
