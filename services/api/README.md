# Artimus server

Keeps the designs of signed-in users. Python 3.13, FastAPI, SQLAlchemy, and PostgreSQL. The editor and the
simulator stay in the browser and work without it.

It holds the projects a user puts in their account, with designs, snapshots, and saved runs, and also finished
examples and the hint that is shown once.

## Run it

From the root of the repository, with Docker running. Fill in at least one provider in `.env`; the file says
where to get the values.

```sh
cp .env.example .env
docker compose up --build        # server and database; the tables are created first
```

- Then run the app as usual (`npm run dev`): **Sign in** is at the bottom left.
- After a change in `.env`: `docker compose up --detach`
- Is it up: <http://localhost:8000/api/health>
- Every request it knows: <http://localhost:8000/api/docs>
- Stop: `docker compose down`. The data stays. `docker compose down --volumes` deletes it too.

Both ports are open to your computer only. The database password in `compose.yaml` is for that and nothing else.

## Work on it

Needs [uv](https://docs.astral.sh/uv/) and the database (`docker compose up -d db`).

```sh
cd services/api
uv sync
uv run pytest                    # makes its own database and drops it afterwards
uv run ruff check . && uv run ruff format . && uv run mypy
```

The app together with the server, from the root: `npm run build && npm run e2e:account`. It uses a database of its
own and a pretend sign-in provider, so it needs no `.env`.

After changing `tables.py`, write the migration, read it, and run the tests, which compare the two:

```sh
ARTIMUS_DATABASE_URL=postgresql+psycopg://artimus:local-only@localhost:54329/artimus \
  uv run alembic revision --autogenerate --rev-id 0003 -m "what changed"
```

## How it works

| | |
|---|---|
| **Users apart** | Every table has the user in its primary and foreign keys, and every query names the user. Someone else's design answers "not found" |
| **Sessions** | A random token in a cookie, 30 days. The database holds only its SHA-256 hash |
| **Signing in** | OAuth with PKCE, then a session of our own. One account per person and provider: they are not joined by email address |
| **Two addresses** | `localhost` and `127.0.0.1` have separate cookies and designs. A sign-in ends on the one it started from |
| **Two computers** | A save says which revision it started from (`baseRevision`). If the design has changed since, the answer is `409 changed_elsewhere` and nothing is overwritten |
| **Designs** | Checked against the AAL JSON Schema and kept as `json`, so they come back exactly as saved. `aal_schema.json` is generated: `npm run emit:schema -w packages/aal-spec` |
| **Two tabs** | The app sends the user it is showing in `X-Artimus-User`. If the cookie belongs to someone else by now, the answer is `401` |
| **Everything at once** | `POST /api/workspace` adds all or nothing and never replaces |
| **Other websites** | A change whose `Origin` is not an address of the app is refused |
| **Errors** | `{"error": {"code", "message"}}`, never with what was sent |
| **Logs** | One JSON line per request: route, status, time, and an id that is also in the `X-Request-Id` header. No names, ids, or content of designs |

## Settings

| Variable | Default |
|---|---|
| `ARTIMUS_DATABASE_URL` | required |
| `ARTIMUS_PUBLIC_URL` | `http://localhost:5173`; the callback addresses at Google and GitHub start with it |
| `ARTIMUS_ALLOWED_ORIGINS` | `["http://127.0.0.1:5173"]`; other addresses of the same app |
| `ARTIMUS_GITHUB_CLIENT_ID`, `ARTIMUS_GITHUB_CLIENT_SECRET` | not offered without them |
| `ARTIMUS_GOOGLE_CLIENT_ID`, `ARTIMUS_GOOGLE_CLIENT_SECRET` | not offered without them |
| `ARTIMUS_DATABASE_POOL_SIZE` | 10 |
| `ARTIMUS_MAX_BODY_BYTES` | 50 MB |
| `ARTIMUS_LOG_LEVEL` | `INFO` |
