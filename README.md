# Artimus

**System Design & Architecture Engineering Platform.** Visually model software
systems, represent them in a structured architecture language (**AAL**), and
simulate how they behave under traffic, capacity limits, and failures.

> **Phase 1 rule:** Artimus works with **no LLM, AI API, agent, embeddings, or
> paid AI service.** AI is Phase 3 and enters only through the interface
> boundaries reserved in Phase 1. See `ARTIMUS_MASTER_CHECKLIST.md` (the
> top-level source of truth and progress tracker).

## Monorepo layout

```
artimus/
  apps/
    web/                 # Vite + React + TS editor (currently tldraw; editor lib under evaluation)
  packages/
    aal-spec/            # AAL v1 schema, types, parser/serializer, fixtures  (M1)
    simulation-engine/   # deterministic discrete-event simulation            (M4)
    shared-contracts/    # DTOs / API contracts shared web ⇄ api              (M2)
  services/
    api/                 # FastAPI + Postgres (added at Milestone 2)
  docs/
    product/             # PRD, UX references, scope
  scripts/
  ARTIMUS_MASTER_CHECKLIST.md
```

## Status

- **Workspace:** npm workspaces. `apps/web` carries its own `node_modules` for now;
  a root `npm install` to hoist happens when the first shared package is wired.
- **Current milestone:** M0 complete (audit + plan). Next: editor-library spike
  (React Flow vs tldraw) → M1 AAL v1.
- **Decisions locked:** Vite SPA (not Next.js); local-first persistence now,
  FastAPI + Postgres at M2; monorepo layout.

## Develop

```bash
npm run dev          # runs apps/web at http://localhost:5173
npm run verify:web   # boundary check + typecheck for apps/web
```

See `apps/web/HANDOFF.md` for the detailed engineering state of the web app
(carried over from the pre-Artimus "architecture-canvas" rendering engine).
