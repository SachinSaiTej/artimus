# Architecture Canvas

A production-grade rendering engine for **software architectures**. The source of
truth is an `ArchitectureModel` — a rendering-library-agnostic description of a
system. A diagram is only *one* visualization of that model.

This is **Phase 1: the rendering engine**. No AI, no auth, no export, no
freehand drawing. Load an Architecture JSON → get an interactive system diagram.

```bash
npm install
npm run dev      # http://localhost:5173
```

Other scripts: `npm run typecheck`, `npm run build`, `npm run check:boundaries`,
`npm run verify` (boundaries + typecheck).

---

## The core principle → an enforced rule

> The `ArchitectureModel` is the source of truth. The renderer is a backend.

Concretely: **only `src/canvas-adapter/` may import `tldraw` / `@tldraw/*`.**
Everything above the adapter speaks `ArchitectureModel` and the `CanvasRenderer`
seam. `scripts/check-boundaries.mjs` fails the build if that rule is violated, so
the decoupling cannot silently rot. Swapping tldraw for React Flow / Konva / SVG
later means writing one new adapter — nothing else changes.

## Data flow

```
Architecture JSON  (any source: file, AI, DB, REST)
      │
      ▼  parser/         Zod structural validation + semantic checks
ArchitectureModel
      │
      ▼  store/          Zustand — the single source of truth
      │
      ▼  canvas/         app-facing boundary; wires store ⇆ adapter events
      │
      ▼  canvas-adapter/ THE ONLY tldraw-aware layer (the seam)
      │                    · to-tldraw: model → shapes + arrow bindings
      │                    · ArchitectureNodeUtil: one custom shape, resolves
      │                      the concrete renderer from the Shape Registry
      ▼
    tldraw  → interactive canvas
```

## Layer responsibilities

| Layer | Responsibility | Knows about tldraw? |
|---|---|---|
| `types/` | The `ArchitectureModel` and its parts | no |
| `models/` | Pure, immutable helpers over the model | no |
| `parser/` | `unknown` → validated `ArchitectureModel` (Zod) | no |
| `renderer/` | Shape Registry + per-type React renderers | no |
| `store/` | Zustand state, actions, reserved future slices | no |
| `canvas/` | App-facing canvas boundary (uses the adapter) | no (via seam) |
| `canvas-adapter/` | **The tldraw backend behind the seam** | **yes** |
| `components/`, `app/` | UI shell + read-only inspector | no |

## Key design decisions

- **One custom tldraw shape, resolved via a Shape Registry.** A single
  `ArchitectureNodeUtil` backs all 15 component types; its renderer calls
  `resolveShape(type)`. No per-type shape class, no switch statement, and the
  shape components (`ServiceShape`, `DatabaseShape`, …) never import tldraw — so
  they are reusable by any future adapter. Add a component type with one
  `registerShape(...)` call.

- **Registry is the single source of a type's presentation** (`label`, `accent`,
  `defaultSize`). Both the canvas and the inspector read it, so they never drift.

- **Edges = native tldraw arrows + bindings.** Bindings auto-resync endpoints
  when a node moves ("drag node → edges follow" is free). All arrow specifics are
  contained in the adapter.

- **`revision`-based loop guard.** The store bumps `revision` only on a full load,
  never on a node-position edit. The canvas re-syncs on `revision`; drags persist
  positions to the model without triggering a re-sync that would fight the drag.

- **Model stays authoritative.** tldraw shape props hold only geometry + ids;
  node content is read from the model through a reference-stable lookup context.
  Node deletion from the canvas is blocked in Phase 1.

## Architecture JSON

Minimal input is supported (size/metadata optional); see
`src/assets/sample-architecture.json` for a full example.

```json
{
  "nodes": [
    { "id": "service1", "type": "service", "label": "User Service", "x": 300, "y": 220 },
    { "id": "database1", "type": "database", "label": "Users DB", "x": 700, "y": 220 }
  ],
  "edges": [{ "id": "edge1", "from": "service1", "to": "database1" }]
}
```

Supported types: `service, database, cache, queue, kafka, redis, apiGateway,
loadBalancer, client, worker, storageBucket, externalApi, cdn, cronJob,
authService` (unknown types degrade to a neutral fallback shape).

## Phase 2 readiness

The pipeline is source-agnostic. Adding AI generation is additive:

```ts
const model = await generateArchitecture(prompt) // returns Architecture JSON
useArchitectureStore.getState().loadArchitecture(model)
```

Reserved (typed, inert) store slices exist for `history`, `ai`, and `layout`, so
undo, AI, and auto-layout slot in without reshaping state.

## Troubleshooting

- **`Cannot find module './rolldown-binding.<platform>.node'` on build/dev.**
  Vite 8's native binding (an npm optional-dependency) occasionally fails to
  install. Fix: `npm install @rolldown/binding-darwin-arm64` (match your
  platform), or `rm -rf node_modules package-lock.json && npm install`.
- Node 20.19+ / 22.12+ is recommended by Vite 8.
