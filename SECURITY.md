# Security

Artimus is a **fully client-side, local-first** application. There is no
backend, no authentication, no network API, and no AI/LLM service. Understanding
that shape is the key to its security posture.

## Threat model 

| Concern | Status | Notes |
|---|---|---|
| Server-side data breach | **N/A** | No server. All data lives in the browser's IndexedDB, per-origin. |
| Secrets / credentials | **None in code** | The app stores no secrets. No API keys, tokens, or env-based secrets are bundled. |
| Untrusted input (imported `.aal.json`) | **Validated at the boundary** | Every import is parsed and schema-validated via `@artimus/aal-spec` (Zod) in `parseAalText` before it touches state or storage. Malformed/hostile JSON is rejected with errors, never partially applied. |
| XSS | **Low** | No `dangerouslySetInnerHTML`, no `eval`, no runtime HTML injection. Imported document strings are rendered as React text nodes (auto-escaped), never as markup. |
| Supply chain | **Pinned lockfile** | Dependencies are locked via `package-lock.json`. Run `npm audit` in CI; see Dependency policy below. |
| Data exfiltration | **No network egress** | The app makes no outbound requests with user data. Nothing leaves the browser. |

## Boundaries

- **Files and share links are the only untrusted entry points.** All AAL ingested from files or
  text goes through `parseAalText` → Zod schema validation. Invalid documents
  produce a surfaced error and are discarded.
- **Persistence is per-origin.** Data in IndexedDB is readable only by the same
  origin. Clearing site data removes everything; there is no cloud copy.
- **A backup holds everything**, including the code details of designs made from code, and is not encrypted.
  Restoring checks the whole file before writing, and only adds: it never replaces or deletes.
- **The simulation engine is pure and deterministic.** It performs arithmetic on
  a validated document — no I/O, no `eval`, no dynamic code.

- **Designs made from code describe that code.** `ingest` only reads files and never runs them. The
  exported `.aal.json` holds names, parameters, file paths, line numbers, and query shapes, but no
  source code or secret values. Treat it as private if the code is. Share links leave out the
  classes and methods always, and code locations, queries, and decision notes unless you tick the box.
- **The folder used for VS Code links** stays in this browser's local storage. It is never exported or shared.

## Reserved for later

- A FastAPI + Postgres backend sits behind the unchanged `ArtimusRepository`
  seam. When introduced it must add: authn/authz, parameterized queries
  (no string-built SQL), per-user data isolation, and input validation at the
  HTTP boundary (reuse the AAL Zod schema server-side).
- AI features enter only through reserved interface boundaries and
  must treat model output as untrusted.

## Dependency policy

- Keep `package-lock.json` committed; installs are reproducible.
- `npm audit` should run in CI; triage anything `high`/`critical`.
- Prefer well-maintained, widely-used libraries; avoid adding dependencies for
  trivial functionality.

## Reporting

This is an early-stage project. Report suspected vulnerabilities by opening a
private security advisory on the repository rather than a public issue.
