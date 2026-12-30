# @artimus/web

The Artimus single-page app: dashboard + React Flow editor + simulate/fault
panels. Vite + React + TypeScript; local-first persistence (IndexedDB) behind
the `ArtimusRepository` seam.

See the repository root `README.md` and `AI_HANDOFF.md` for setup, layout, and
invariants.

```bash
npm run dev       # from repo root → http://127.0.0.1:5173
npm run verify    # boundaries + typecheck + tests
```

`src/app/` shell, dashboard, router, camera between levels · `src/editor/` editor + simulation UI ·
`src/project/` all services of a project · `src/code/` classes, methods, calls in order ·
`src/persistence/` repository seam · `src/assets/` bundled sample AAL.
