import json
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from pathlib import Path

import pytest
from alembic import command
from sqlalchemy import text, update

from artimus_api import tables
from artimus_api.main import create_app
from artimus_api.schemas import now

REPO = Path(__file__).parents[3]


def aal(*names: str, **extra) -> dict:
    components = [
        {"id": n, "type": "service", "name": n, "position": {"x": 0, "y": 0}, "config": {}, "metadata": {}}
        for n in names
    ]
    return {"aalVersion": "1.5", "system": {"id": "s", "name": "S"}, "components": components, "connections": [],
            "metadata": {}, **extra}  # fmt: skip


def ok(response, status: int = 200):
    assert response.status_code == status, response.text
    return response.json() if response.content else None


def code(response) -> tuple[int, str]:
    return response.status_code, response.json()["error"]["code"]


def design(client, project="p", id="a", document=None) -> dict:
    client.post("/api/projects", json={"id": project, "name": "Shop"})
    body = {"id": id, "projectId": project, "name": "Orders", "aal": document or aal("x")}
    return ok(client.post("/api/architectures", json=body), 201)


def save(client, base: int, document: dict, id="a"):
    return client.put(f"/api/architectures/{id}/document", json={"aal": document, "baseRevision": base})


# --- Who may do what ---


def test_everything_but_health_needs_a_session(app, anonymous):
    assert ok(anonymous.get("/api/health")) == {"status": "ok"}
    checked = 0
    for path, operations in app.openapi()["paths"].items():
        if path in ("/api/health", "/api/session") or path.startswith("/api/auth/"):
            continue
        for method in operations:
            url = path.replace("{", "").replace("}", "")
            response = anonymous.request(method, url)
            assert code(response) == (401, "not_signed_in"), (method, path)
            checked += 1
    assert checked > 15


def test_a_session_ends(app, client):
    user = ok(client.get("/api/session"))["user"]
    assert user["name"] == "Someone"
    with app.state.engine.begin() as db:
        db.execute(
            update(tables.Session).where(tables.Session.user_id == user["id"]).values(expires_at=now() - timedelta(1))
        )
    assert ok(client.get("/api/session"))["user"] is None
    assert code(client.get("/api/projects")) == (401, "not_signed_in")


def test_users_do_not_see_or_touch_each_others_work(sign_in):
    alice, bob = sign_in(), sign_in()
    design(alice)
    ok(alice.post("/api/architectures/a/versions", json={"id": "v", "label": "v1"}), 201)
    run = {"id": "r", "label": "r1", "config": {}, "summary": {}}
    ok(alice.post("/api/architectures/a/runs", json=run), 201)
    before = ok(alice.get("/api/workspace"))

    for response in [
        bob.get("/api/projects/p"),
        bob.patch("/api/projects/p", json={"name": "Mine"}),
        bob.put("/api/projects/p/view", json={"view": {}}),
        bob.get("/api/architectures/a"),
        bob.patch("/api/architectures/a", json={"name": "Mine"}),
        save(bob, 1, aal()),
        bob.delete("/api/architectures/a"),
        bob.post("/api/architectures/a/versions", json={"id": "v2", "label": "x"}),
        bob.post("/api/versions/v/restore", json={"baseRevision": 1}),
        bob.delete("/api/projects/p"),
        bob.post("/api/architectures/a/runs", json=run),
        bob.post("/api/architectures", json={"id": "b", "projectId": "p", "name": "B", "aal": aal()}),
    ]:
        assert code(response) == (404, "not_found"), response.request.url
    for url in ("/api/projects", "/api/projects/p/architectures", "/api/architectures/a/versions"):
        assert ok(bob.get(url)) == []
    ok(bob.delete("/api/runs/r"), 204)
    ok(bob.delete("/api/architectures/a/runs"), 204)
    assert ok(alice.get("/api/workspace")) == before

    # The same ids are free in another account.
    design(bob)
    assert ok(alice.get("/api/workspace")) == before


def test_changes_from_other_websites_are_refused(client):
    body = {"id": "p", "name": "P"}
    assert code(client.post("/api/projects", json=body, headers={"Origin": "https://evil.example"})) == (
        403,
        "wrong_origin",
    )
    assert code(client.post("/api/projects", json=body, headers={"Origin": "null"})) == (403, "wrong_origin")
    ok(client.post("/api/projects", json=body, headers={"Origin": "http://localhost:5173"}), 201)


# --- Projects and designs ---


def test_projects(client):
    created = ok(client.post("/api/projects", json={"id": "p", "name": "Old"}), 201)
    assert created["createdAt"].endswith("Z") and len(created["createdAt"]) == len("2026-12-30T10:00:00.000Z")
    ok(client.post("/api/projects", json={"id": "q", "name": "Other"}), 201)
    assert code(client.post("/api/projects", json={"id": "p", "name": "Again"})) == (409, "id_taken")

    assert ok(client.patch("/api/projects/p", json={"name": "New"}))["name"] == "New"
    assert [p["id"] for p in ok(client.get("/api/projects"))] == ["p", "q"]  # last changed first
    ok(client.patch("/api/projects/p", json={"archived": True}))
    assert [p["id"] for p in ok(client.get("/api/projects"))] == ["q"]
    assert len(ok(client.get("/api/projects", params={"includeArchived": True}))) == 2

    before = ok(client.get("/api/projects/p"))
    view = {"hidden": ["a"], "positions": {"service:a": {"x": 1.5, "y": 2}}}
    after = ok(client.put("/api/projects/p/view", json={"view": view}))
    assert after == {**before, "view": view}


def test_designs_come_back_exactly_as_saved(client):
    examples = sorted([*REPO.glob("examples/**/*.json"), *REPO.glob("packages/aal-spec/fixtures/valid/*.json")])
    documents = [d for d in (json.loads(f.read_text()) for f in examples) if "aalVersion" in d]
    assert len(documents) > 5
    design(client)
    for base, document in enumerate(documents, start=1):
        ok(save(client, base, document))
        # As text, because the order of the keys must not change either.
        assert json.dumps(ok(client.get("/api/architectures/a"))["aal"]) == json.dumps(document)


def test_a_save_never_overwrites_a_newer_one(client):
    design(client)
    assert ok(save(client, 1, aal("mine")))["revision"] == 2
    late = save(client, 1, aal("late"))
    assert code(late) == (409, "changed_elsewhere") and late.json()["error"]["revision"] == 2
    assert ok(client.get("/api/architectures/a"))["aal"]["components"][0]["id"] == "mine"

    # Renaming is not a change of the document.
    ok(client.patch("/api/architectures/a", json={"name": "Renamed"}))
    assert ok(save(client, 2, aal()))["revision"] == 3


def test_of_saves_at_the_same_moment_one_wins(client):
    design(client)
    with ThreadPoolExecutor(8) as pool:
        statuses = list(pool.map(lambda i: save(client, 1, aal(f"c{i}")).status_code, range(8)))
    assert sorted(statuses) == [200] + [409] * 7


def test_snapshots(client):
    design(client, document=aal("first"))
    ok(client.post("/api/architectures/a/versions", json={"id": "v", "label": "v1"}), 201)
    ok(save(client, 1, aal("second")))
    stale = client.post("/api/versions/v/restore", json={"baseRevision": 1})
    assert code(stale) == (409, "changed_elsewhere")
    restored = ok(client.post("/api/versions/v/restore", json={"baseRevision": 2}))
    assert restored["aal"] == aal("first") and restored["revision"] == 3
    assert code(save(client, 2, aal("stale"))) == (409, "changed_elsewhere")
    assert [v["label"] for v in ok(client.get("/api/architectures/a/versions"))] == ["v1"]


def test_runs_and_deleting(client):
    design(client)
    for id in ("r1", "r2", "r3"):
        body = {"id": id, "label": id, "config": {"faults": []}, "summary": {"endToEndLatencyMs": None}}
        ok(client.post("/api/architectures/a/runs", json=body), 201)
    ok(client.delete("/api/runs/r1"), 204)
    assert {r["id"] for r in ok(client.get("/api/architectures/a/runs"))} == {"r2", "r3"}
    ok(client.delete("/api/architectures/a/runs"), 204)
    assert ok(client.get("/api/architectures/a/runs")) == []

    ok(client.post("/api/architectures/a/versions", json={"id": "v", "label": "v1"}), 201)
    ok(client.delete("/api/architectures/a"), 204)
    assert code(client.get("/api/architectures/a")) == (404, "not_found")
    assert ok(client.get("/api/workspace"))["versions"] == []


def test_deleting_a_project_takes_its_designs_along(client):
    design(client)
    design(client, project="q", id="b")
    ok(client.post("/api/architectures/a/versions", json={"id": "v", "label": "v1"}), 201)
    ok(client.delete("/api/projects/p"), 204)
    left = ok(client.get("/api/workspace"))
    assert [p["id"] for p in left["projects"]] == ["q"]
    assert [a["id"] for a in left["architectures"]] == ["b"] and left["versions"] == []
    assert code(client.delete("/api/projects/p")) == (404, "not_found")


def test_a_page_of_one_user_does_not_write_into_the_account_of_another(client):
    me = ok(client.get("/api/session"))["user"]["id"]
    body = {"id": "p", "name": "P"}
    refused = client.post("/api/projects", json=body, headers={"X-Artimus-User": "user_other"})
    assert code(refused) == (401, "not_signed_in")
    ok(client.post("/api/projects", json=body, headers={"X-Artimus-User": me}), 201)


# --- Everything at once ---


def test_a_workspace_moves_between_accounts_unchanged(sign_in):
    source, target = sign_in(), sign_in()
    design(source)
    ok(source.post("/api/architectures/a/versions", json={"id": "v", "label": "v1"}), 201)
    ok(source.post("/api/architectures/a/runs", json={"id": "r", "label": "r", "config": {}, "summary": {}}), 201)
    ok(source.patch("/api/projects/p", json={"archived": True}))
    everything = ok(source.get("/api/workspace"))
    ok(target.post("/api/workspace", json=everything), 204)
    assert ok(target.get("/api/workspace")) == everything

    # Again, with one new project: refused as a whole.
    more = {**everything, "projects": [{**everything["projects"][0], "id": "new"}, *everything["projects"]]}
    assert code(target.post("/api/workspace", json=more)) == (409, "id_taken")
    assert ok(target.get("/api/workspace")) == everything


def test_a_workspace_cannot_point_at_what_is_not_there(client):
    stray = {"id": "a", "projectId": "gone", "name": "A", "aal": aal(), "createdAt": "2026-12-30T10:00:00.123Z",
             "updatedAt": "2026-12-30T10:00:00.123Z"}  # fmt: skip
    body = {"projects": [], "architectures": [stray], "versions": [], "simulationRuns": []}
    assert code(client.post("/api/workspace", json=body)) == (422, "missing_parent")


# --- What is not accepted ---


@pytest.mark.parametrize(
    "document",
    [
        {},
        aal(aalVersion="9.9"),
        aal(extra=1),
        aal(components=[{"id": "x"}]),
        aal(metadata={"n": float("nan")}),
    ],
)
def test_invalid_designs_are_refused(client, document):
    design(client)
    body = json.dumps({"aal": document, "baseRevision": 1})
    response = client.put("/api/architectures/a/document", content=body, headers={"Content-Type": "application/json"})
    assert code(response) == (422, "invalid_request")


def test_odd_text_is_refused_or_kept(client):
    assert code(client.post("/api/projects", json={"id": "p", "name": "a\0b"})) == (422, "invalid_request")
    lone = {"content": '{"id": "p", "name": "\\ud800"}', "headers": {"Content-Type": "application/json"}}
    assert code(client.post("/api/projects", **lone)) == (422, "invalid_request")
    name = "'; DROP TABLE projects; -- 😀"
    assert ok(client.post("/api/projects", json={"id": "p", "name": name}), 201)["name"] == name
    odd = {"note": "nul \0 and 😀"}
    assert ok(client.put("/api/projects/p/view", json={"view": odd}))["view"] == odd
    assert ok(client.get("/api/projects/p"))["view"] == odd
    assert client.get("/api/projects/a%00b").status_code in (404, 422)
    deep = '{"view": ' + '{"a":' * 5000 + "1" + "}" * 5000 + "}"
    assert client.put("/api/projects/p/view", content=deep, headers=lone["headers"]).status_code in (400, 422)


def test_large_requests_are_refused(client):
    chunk = b" " * 1024 * 1024
    assert code(client.post("/api/projects", content=chunk * 3)) == (413, "too_large")
    streamed = client.post("/api/projects", content=iter([chunk] * 3), headers={"Content-Type": "application/json"})
    assert streamed.status_code == 413


def test_the_database_being_down_is_said_plainly(settings):
    from fastapi.testclient import TestClient

    down = settings.model_copy(update={"database_url": "postgresql+psycopg://x:secret@127.0.0.1:1/x"})
    client = TestClient(create_app(down), cookies={"artimus_session": "x"})
    for url in ("/api/health", "/api/projects"):
        response = client.get(url)
        assert code(response) == (503, "database_unavailable")
        assert "secret" not in response.text


# --- In step with the rest of the repository ---


def test_the_aal_schema_is_the_published_one():
    published = REPO / "docs/aal/AAL_JSON_SCHEMA.json"
    assert (REPO / "services/api/artimus_api/aal_schema.json").read_text() == published.read_text()


def test_migrations_match_the_tables_and_can_be_undone(app, settings, alembic_config):
    command.check(alembic_config)
    command.downgrade(alembic_config, "base")
    with app.state.engine.connect() as db:
        left = db.scalars(text("SELECT tablename FROM pg_tables WHERE schemaname = 'public'")).all()
    assert left == ["alembic_version"]
    command.upgrade(alembic_config, "head")
