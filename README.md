# Artimus

[![CI](https://github.com/SachinSaiTej/artimus/actions/workflows/ci.yml/badge.svg?branch=phase-2)](https://github.com/SachinSaiTej/artimus/actions/workflows/ci.yml)

> **A flight simulator for system design — Design it. Load it. Break it. Explain it.**

**System Design & Architecture Engineering Platform.** Visually model software
systems, represent them in a structured architecture language (**AAL**), and
simulate how they behave under traffic, capacity limits, and failures.

> **Phase 1 rule:** Artimus works with **no LLM, AI API, agent, embeddings, or
> paid AI service.** AI is Phase 3 and enters only through the interface
> boundaries reserved in Phase 1. See `ARTIMUS_MASTER_CHECKLIST.md` (the
> top-level source of truth and progress tracker).

## What it does today

- **Dashboard** — projects & architectures, create / rename / duplicate /
  archive / delete, import AAL JSON, and one-click **Load sample**.
- **Visual editor** — React Flow canvas: iconed **searchable** palette,
  drag-to-add, move, connect, **duplicate** (⌘/Ctrl+D), delete, a properties
  inspector, live validation, undo/redo, and **snapshots** (version history).
- **AAL** — every architecture is a validated AAL v1 document (vendor-neutral
  JSON). Import/export round-trips through a Zod schema.
- **Simulation** — deterministic analytical model (flow propagation + M/M/1
  queueing): per-component utilization, latency, throughput, bottlenecks, a
  load-sweep chart, baseline comparison, named **scenarios**, and **run history**.
- **Failure injection** — component/connection outage, capacity degradation,
  latency increase, modeled as document transforms; the canvas shows DOWN /
  impacted overlays and the panel compares degraded vs healthy.
- **Local-first** — all data persists in the browser's IndexedDB behind the
  `ArtimusRepository` seam. No backend, no account, no secrets.

## Monorepo layout

```
artimus/
  apps/
    web/                 # Vite + React + TS app: dashboard + React Flow editor + simulate
  packages/
    aal-spec/            # AAL v1 schema (Zod), types, catalogue, parser/serializer   (M1)
    simulation-engine/   # deterministic analytical simulation + fault injection      (M4/M6)
  docs/
    aal/                 # AAL spec, catalogue, validation rules, JSON schema
    simulation/          # simulation model assumptions & limitations
    performance/         # performance baseline
    product/             # PRD, UX references, scope
    VISION_AND_ROADMAP.md  # Phase 1→2→3 + AI-readiness interface map
    TESTING_GUIDE.md · FEATURES.md
  examples/              # sample AAL architectures
  ARTIMUS_MASTER_CHECKLIST.md
  SECURITY.md
```

## Status

Phase 1 milestones **M0–M7 complete**. Local-first; a FastAPI + Postgres backend
is deferred behind the unchanged `ArtimusRepository` seam.

Building further? Start at [PHASE_HANDOFF.md](PHASE_HANDOFF.md) (the on-ramp to
Phase 2 codebase intelligence and Phase 3 AI assistance).

## Develop

Requires **Node ≥ 22.12** (`nvm use` reads `.nvmrc`). Older Node 22 silently
skips Vite/rolldown native bindings and the build fails.

```bash
npm install
npm run dev          # apps/web at http://127.0.0.1:5173  (use 127.0.0.1, not localhost)
npm run verify       # typecheck + tests across all workspaces
npm run build        # production build → apps/web/dist
```

> Tip: Vite binds IPv4 `127.0.0.1`; open that host rather than `localhost`
> (which can resolve to IPv6 and refuse the connection).

## Deploy

Static SPA. Configured for Vercel via `vercel.json`
(`buildCommand: npm run build`, output `apps/web/dist`). Any static host works —
serve `apps/web/dist` with an SPA fallback to `index.html`.

## Learn the AAL

See `LEARNME.md` for a hands-on AAL tutorial and `docs/aal/` for the full spec.
Load the bundled sample from the dashboard, or import
`examples/ecommerce-checkout.aal.json`.
