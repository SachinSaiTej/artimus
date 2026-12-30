# Artimus — Handoff for AI Sessions

Read this first if you are an AI assistant picking up Artimus. It tells you the
invariants to respect, how the codebase is laid out, how to run and verify, what
is done, and where to add features next. The single source of truth for scope
and progress is **`ARTIMUS_MASTER_CHECKLIST.md`** — reconcile with it, don't
replace it. For the product trajectory (Phase 1 → 2 → 3) and the AI-readiness
interface seams that bridge to it, read **`docs/VISION_AND_ROADMAP.md`**.

Written for: an AI coding assistant (or engineer) new to this repo.

---

## 1. What Artimus is

A system-design & architecture engineering platform. Users visually model a
system, it is represented in **AAL** (Artimus Architecture Language, canonical
JSON), and a **deterministic analytical engine** simulates traffic, capacity,
latency, and failures. Phase 1 is feature-complete (milestones M0–M7 merged to
`main`).

## 2. Hard invariants (do not break)

1. **No AI in Phase 1.** No LLM, AI API, agent, embeddings, or paid AI service.
   AI is Phase 3 and enters only through reserved interface boundaries. If a
   task seems to need AI, it is out of Phase 1 scope — flag it, don't add it.
2. **`main` is a known-good restore point.** Work on a branch
   (`feat/<name>` or `feat/mN-<name>`), verify, then merge with `--no-ff`.
3. **Only mark a checklist item done when the user confirms** it works. You may
   implement and test, but the user owns "done".
4. **Push only when the user asks.** Commit/merge locally; do not `git push`
   unprompted.
5. **Persistence goes through the `ArtimusRepository` seam** — never hit
   IndexedDB or a future backend directly from UI code.
6. **Untrusted input is validated at the boundary** via the AAL Zod schema
   (`parseAalText`). Never partially apply an invalid document.

## 3. Conventions

- **Commits**: conventional (`feat:`, `fix:`, `refactor:`, `docs:`, `test:`,
  `chore:`). Co-author trailer as configured by the session.
- **TypeScript strictness** (will bite you): `strict`,
  `noUncheckedIndexedAccess`, `verbatimModuleSyntax` (use `import type`),
  `erasableSyntaxOnly` (**no enums** — use `as const` + union types),
  `noUnusedLocals/Parameters`.
- **Style**: follow the file you're in. Inline-style React components are the
  established pattern in the editor/dashboard; CSS vars (`--color-*`,
  `--font-*`) come from `apps/web/src/index.css`.
- Package `tsconfig` `include` is `["src","test"]` — **scripts run via `tsx`**
  and are intentionally not typechecked (don't add `scripts` to `include`).

## 4. Layout

```
apps/web/                         # Vite + React + TS SPA (the whole UI)
  src/app/        AppShell, Dashboard, repository, hash router, camera (moves between code levels)
                  (legacy pre-AAL spike/tldraw code removed in M8 slice 1)
  src/editor/     EditorApp (orchestrator) + canvas, palette, inspector,
                  topbar, simulate panel, faults editor, mappings, sim/fault views
  src/project/    project view: all services of a project, topics, paths across services
  src/code/       code view: service → class → method, sequence diagram, VS Code links
  src/share/      share links, and what is left out of them
  src/persistence/  ArtimusRepository seam: IndexedDb + InMemory impls, io (import/export)
  src/assets/     bundled sample AAL
  test/           vitest (node env, @ → src)
packages/aal-spec/              # AAL v1: schema (Zod), types, catalogue, validate, parse
packages/ingest/                # source code + infrastructure → AAL, incl. metadata.codeMap (parse only)
packages/layout/                # arranges diagrams (ELK)
packages/simulation-engine/     # analytical engine + fault injection (pure, deterministic)
docs/                           # aal/, simulation/, performance/, product/, TESTING_GUIDE, FEATURES
examples/                       # sample .aal.json
```

Key files worth reading before editing:
- `apps/web/src/editor/EditorApp.tsx` — central state owner (doc ref, history,
  sim state, fault state). Most editor features touch this.
- `apps/web/src/editor/aal-mapping.ts` — AAL ⇄ React Flow node/edge mapping.
- `packages/aal-spec/src/commands.ts` — `applyCommand`: the ONLY way edits change a
  document. New editor features add/extend a command, then `dispatch` it.
- `packages/aal-spec/src/code-map.ts` — shape of `metadata.codeMap`; read it only through `readCodeMap`.
- `apps/web/src/code/CodeView.tsx` — the code view; it lies on top of the still-mounted diagram, and
  the level is part of the address (`src/code/location.ts`).
- `packages/aal-spec/src/*` — schema + catalogue (component types + defaults).
- `packages/simulation-engine/src/{simulate,graph,faults}.ts` — the model.

## 5. Run & verify

```bash
npm install
npm run dev        # http://127.0.0.1:5173  (NOT localhost — see gotchas)
npm run verify     # typecheck + all tests (all workspaces)
npm run build      # production build → apps/web/dist
npm run e2e        # Playwright smoke vs the production build (build first)
```

Engine dev CLI:
```bash
npm run simulate --workspace packages/simulation-engine -- <ABSOLUTE_PATH> [entryId] [rateRps]
```
(Workspace sets CWD to the package dir — pass an **absolute** path.)

## 6. Gotchas we already hit

- **Node ≥ 22.12 required.** On older Node, npm silently skips optional native
  bindings (rolldown, Tailwind oxide) whose `engines` don't match → "Cannot find
  native binding" at build time. `nvm use` (reads `.nvmrc`), then
  `rm -rf node_modules && npm ci`.
- **Keep the lockfile in sync.** CI runs `npm ci`, which fails if
  `package-lock.json` drifts from any `package.json`. After changing deps, commit
  the updated lockfile.

- **Open `127.0.0.1`, not `localhost`.** Vite binds IPv4; `localhost` can resolve
  to IPv6 `::1` and refuse the connection.
- **Vite dep cache 504 ("Outdated Optimize Dep")** after adding a dependency
  while the server is running: stop the dev server, `rm -rf
  apps/web/node_modules/.vite`, restart with `npm run dev -- --force`.
- **`noUnusedLocals`** fails the build if you declare a var/param you don't use —
  common when scaffolding.
- Data is **per-origin IndexedDB**; "it's gone" usually means a different origin
  or cleared site data, not a bug.

## 7. State of each milestone

M0–M7 are complete and merged (see the status table at the top of
`ARTIMUS_MASTER_CHECKLIST.md`). Highlights:
- M1 AAL spec + catalogue · M2 persistence seam (local-first) · M3 editor ·
  M4 analytical engine · M5 simulate dashboard · M6 fault injection ·
  M7 hardening/demo (sample data, deploy config, security/perf docs).

Explicitly **deferred** (not bugs, not TODOs to silently pick up):
- FastAPI + Postgres backend (behind `ArtimusRepository`).
- Stochastic / time-stepped simulation + temporal auto-recovery.
- Catalogue capacity/latency accuracy pass from vendor docs.
- All AI features (Phase 3).

## 8. Good next features (if asked to extend)

> **Superseded (2026-12-23):** the decided plan is `ARTIMUS_MASTER_CHECKLIST.md`
> PART M (M8–M13). M8–M11 are owner-verified and on `main`
> (2026-12-30). M13 (§40, HLD→LLD zoom) is owner-verified and on `main` too; M12 (§39, AI)
> comes after it. The
> list below is kept for context.

Each should land on its own branch with tests and a checklist reconcile. Ordered
roughly by leverage (see `docs/VISION_AND_ROADMAP.md` for the why):
- **Extract the command interface** — mutations are inline in `EditorApp`; pull
  them into a reusable `applyCommand(doc, op) → { doc, issues }` module so future
  AI/ingestion reuse the same validated path (§13). Top pre-Phase-2 refactor.
- **AAL diff** — structured change set between two documents (Version/diff seam).
- **Groups / boundaries** — render AAL `groups` as containers on the canvas.
- **Code-split the editor** from the dashboard (perf; see
  `docs/performance/PERFORMANCE_BASELINE.md`).
- **Backend slice** — implement `ArtimusRepository` against FastAPI + Postgres;
  reuse the AAL Zod schema server-side; keep the seam unchanged.
- **Stochastic simulation mode** — unlocks percentiles, time-series, queue depth,
  and temporal recovery. The seeded PRNG seam (`createRng`) is already in place.
- **Export to diagram/image** and shareable read-only links.

Already done (don't rebuild): searchable palette, component duplication,
snapshots/version-history UI, scenarios, and run history.

## 9. How to work a task (checklist)

1. Branch from `main`.
2. Implement; prefer pure, testable modules (mirror `sim-view.ts` /
   `fault-view.ts` for UI logic, engine modules for model logic).
3. Add tests; run `npm run verify` (and `npm run build` for UI-facing work).
4. Update `ARTIMUS_MASTER_CHECKLIST.md` (tick tasks + status table + changelog).
5. Commit (conventional), merge to `main` with `--no-ff`.
6. Report to the user what to test. Mark "done" only on their confirmation.
   Push only when they ask.
