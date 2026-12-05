# Architecture Canvas — Handoff / Continuation Doc

> Read this first if you're picking up the project on a fresh account/session.
> It captures the **why**, the **plan**, the **current state**, and **exactly
> where to continue**. The `README.md` is the user-facing doc; this is the
> engineering handoff.

---

## 1. What we're building (and what we're deliberately NOT building)

**Product:** An *AI-Native System Architecture Canvas*. It models software
architectures and renders them visually.

**The one philosophy that governs every decision:**

> This is **NOT an Excalidraw/tldraw clone.** The `ArchitectureModel` is the
> single source of truth. A *diagram* is only one visualization of that model.
> tldraw is a **swappable rendering backend**, not the app.

Consequences of that philosophy that must never be violated:
- Core code speaks `ArchitectureModel`, never "diagram" concepts. Avoid the word
  "Diagram" in core types/modules.
- Replacing tldraw with React Flow / Konva / raw SVG must require changing **only
  one layer** (`src/canvas-adapter/`). This is enforced by a build check, not
  just convention (see §4).

**Scope — Phase 1 ONLY (this is what's built):** the rendering engine.
- Load an Architecture JSON → interactive system diagram.
- Features: render nodes/edges, pan, zoom, select node/edge, move nodes (persist
  positions back to the model), hover states.
- **Explicitly out of scope for Phase 1:** AI generation, auth, real-time
  collaboration, export, freehand drawing, node resize/rotate, node creation/
  deletion from the canvas.

**Required stack (all in place):** React 19 + TypeScript + Vite 8 + Tailwind v4
+ shadcn/ui-style components + Zustand + tldraw (latest, v5.2.5) + Zod v4.

**Design language:** dark, minimal, Linear/Raycast aesthetic.

**Engineering standards:** SOLID, clean architecture, no `any`, small
single-purpose functions, composition over inheritance, strict TS.

---

## 2. Current status — DONE and VERIFIED

Phase 1 is **functionally complete**. Verified:
- ✅ `npm run verify` passes (boundary check + typecheck, zero errors).
- ✅ `npm run build` succeeds (production build).
- ✅ Dev server serves all modules (200, no console errors) at
  http://localhost:5173.
- ✅ Live-reload of the architecture file works **in place** (HMR, not full page
  reload) — empirically confirmed in the dev log (`hmr update` not `page
  reload`). Camera/app state is preserved on JSON edit.

**The ONE thing not verified by me:** the actual rendered pixels. Browser
automation was unavailable this session (Chrome extension declined — **do not
re-suggest it**). The user needs to eyeball the canvas at http://localhost:5173.
Everything compiles, type-checks, builds, and serves; visual QA is the only open
item and it's a human step.

---

## 3. The mental model / data flow

```
Architecture JSON  (any source: file, AI, DB, REST)
      │
      ▼  parser/         Zod structural validation + semantic checks
ArchitectureModel        (the source of truth)
      │
      ▼  store/          Zustand — single source of truth at runtime
      │
      ▼  canvas/         app-facing boundary; wires store ⇆ adapter events
      │
      ▼  canvas-adapter/ THE ONLY tldraw-aware layer (the seam)
      │                    · to-tldraw: model → shapes + arrow bindings
      │                    · ArchitectureNodeUtil: ONE custom shape, resolves
      │                      the concrete renderer from the Shape Registry
      ▼
    tldraw  → interactive canvas
```

Key runtime invariant — the **`revision`-based loop guard**:
- The store bumps `revision` only on a **full load** (`loadArchitecture`), never
  on a node-position edit (`setNodePosition`).
- The canvas re-syncs the whole model when `revision` changes.
- Dragging a node persists its position to the model **without** bumping
  `revision`, so the drag doesn't trigger a re-sync that would fight the user.

---

## 4. The decoupling seam (the most important architectural rule)

**Only `src/canvas-adapter/` may import `tldraw` / `@tldraw/*`.** Everything
above the adapter speaks `ArchitectureModel` + the `CanvasRenderer` seam
interface. This is enforced by `scripts/check-boundaries.mjs`, which fails the
build if any file outside `src/canvas-adapter/` imports tldraw. The decoupling
therefore cannot silently rot.

To swap the rendering backend later: write one new adapter directory that
implements the `CanvasRenderer` FC contract (`src/canvas-adapter/canvas-renderer.ts`)
and re-export it from `src/canvas-adapter/index.ts` as `Canvas`. Nothing above
changes.

---

## 5. Layer responsibilities

| Layer | Responsibility | Knows tldraw? |
|---|---|---|
| `types/` | The `ArchitectureModel` and its parts | no |
| `models/` | Pure, immutable helpers over the model | no |
| `parser/` | `unknown` → validated `ArchitectureModel` (Zod) | no |
| `renderer/` | Shape Registry + per-type React renderers | no |
| `store/` | Zustand state, actions, reserved future slices | no |
| `canvas/` | App-facing canvas boundary (uses the adapter) | no (via seam) |
| `canvas-adapter/` | **The tldraw backend behind the seam** | **YES** |
| `components/`, `App` | UI shell + read-only inspector | no |

---

## 6. Key design decisions (and the reasoning behind each)

- **One custom tldraw shape, resolved via a Shape Registry — NO switch
  statements.** A single `ArchitectureNodeUtil` backs all 15 component types; its
  renderer calls `resolveShape(type)` to get the concrete React component. Adding
  a component type = one `registerShape(...)` call. The shape components
  (`ServiceShape`, `DatabaseShape`, …) never import tldraw, so any future adapter
  can reuse them.

- **The Registry is the single source of a type's presentation** (`label`,
  `accent`, `defaultSize`, icon). Both the canvas and the inspector read from it,
  so they can never drift out of sync.

- **Edges = native tldraw arrows + arrow bindings.** Chosen deliberately in the
  design review over drawing our own lines: bindings make tldraw auto-resync
  arrow endpoints when a node moves, so "drag node → edges follow" is free and
  robust. All arrow specifics stay inside the adapter.

- **Model stays authoritative.** tldraw shape props hold ONLY geometry + ids
  (`w, h, nodeType, nodeId`). All display content is read from the model via a
  reference-stable React context (`ArchitectureNodeLookupContext`). Node deletion
  from the canvas is blocked in Phase 1.

- **Forward-compatible metadata.** Zod schemas use `.catchall(z.unknown())` on
  metadata objects so unknown future fields don't fail validation.

- **Parser distinguishes fatal vs. warning.** Duplicate ids = fatal error;
  dangling edges / bad group refs = warnings (rendered, with a banner). Dangling
  edges are skipped at render time.

---

## 7. tldraw v5 gotchas already solved (do NOT relearn these the hard way)

tldraw v5 drifted from v4 in ways that cost real time. All resolved:

- **Registering a custom shape type** is done by augmenting the
  `TLGlobalShapePropsMap` interface in module `@tldraw/tlschema`:
  ```ts
  declare module '@tldraw/tlschema' {
    interface TLGlobalShapePropsMap {
      'architecture-node': ArchitectureNodeProps
    }
  }
  ```
  Without this, `TLShape` doesn't include the custom type and you get
  "not assignable to TLShape" / "no overlap" type errors.

- **Selection indicator** is no longer JSX `indicator()`. v5 has an abstract
  `getIndicatorPath(shape): Path2D | undefined`. We return
  `new Path2D()` + `path.roundRect(0,0,w,h,10)`.

- **Arrow labels** use `richText: TLRichText`, NOT `text`. Build it with
  `toRichText(edge.label ?? '')` imported from `@tldraw/tlschema` (NOT re-exported
  by the `tldraw` package — that's why `@tldraw/tlschema` is a pinned direct dep).

- **Vite 8 / rolldown native binding bug.** Build/dev may fail with
  `Cannot find module './rolldown-binding.<platform>.node'` (npm optional-deps
  bug). Fix: `npm install @rolldown/binding-darwin-arm64` (match platform), or
  `rm -rf node_modules package-lock.json && npm install`.

- **TS6 config drift.** `baseUrl` is deprecated → removed (kept `paths` under
  bundler moduleResolution). `erasableSyntaxOnly` is ON → **no `enum`** (use
  `as const` tuples + union types). `verbatimModuleSyntax` → use `import type`.
  `strict` + `noUncheckedIndexedAccess` are on.

- **`require('tldraw')` hangs** — it's ESM-only. Don't probe it with `require`;
  use `tsc --noEmit` probe files to check exports.

---

## 8. File-by-file map (what lives where)

**Core model (tldraw-free):**
- `src/types/architecture.ts` — `NODE_TYPES` const tuple (the 15 types), derived
  `NodeType` union; `NODE_STATUSES`, `EDGE_LINE_KINDS`, `EDGE_DIRECTIONS`;
  interfaces `NodeMetadata`/`EdgeMetadata`/`GroupMetadata`/`ArchitectureMetadata`
  (each open via `[key: string]: unknown`); `ArchitectureNode`/`ArchitectureEdge`/
  `ArchitectureGroup`/`ArchitectureModel`.
- `src/models/architecture.ts` — pure helpers: `createEmptyArchitecture`,
  `indexNodesById`, `findNodeById`, `findEdgeById`, `withNodePosition` (immutable,
  returns same ref if unchanged), `findDanglingEdges`.

**Parser (tldraw-free):**
- `src/parser/schema.ts` — Zod schemas; `z.enum(NODE_TYPES)`; metadata schemas
  with `.catchall(z.unknown())`.
- `src/parser/parse.ts` — `parseArchitecture(input: unknown): ParseResult`
  (discriminated union ok/error). Structural (Zod) + semantic checks.

**Renderer / Shape Registry (tldraw-free):**
- `src/renderer/types.ts` — `ArchitectureShapeProps {node, selected, hovered}`,
  `ShapeDefinition {type, component, defaultSize, label, accent}`.
- `src/renderer/shape-registry.ts` — `registerShape`, `registerFallbackShape`,
  `resolveShape`, `getShapeDefinition`, `getRegisteredShapes`, `getDefaultSize`.
- `src/renderer/components/NodeShell.tsx` — shared card (accent border-left,
  status dot, icon tile, hover/selected via props, `pointer-events-none`).
- `src/renderer/components/define-shape.tsx` — `defineCardShape(spec)` factory.
- `src/renderer/components/DatabaseShape.tsx` — bespoke SVG cylinder (proves the
  registry supports heterogeneous, non-card renderers).
- `src/renderer/register-shapes.ts` — `setupRenderer()` (idempotent) wires all 15
  types + fallback with icons (lucide-react), accents, labels, sizes.

**Store (tldraw-free):**
- `src/store/architecture-store.ts` — `useArchitectureStore`. State: architecture,
  revision, selection, viewport, loadError, warnings + reserved inert slices
  `history`/`ai`/`layout`. Actions: `loadArchitecture` (parse + bump revision),
  `setArchitecture`, `setNodePosition` (NO revision bump), `setSelection`,
  `clearSelection`, `setViewport`.
- `src/hooks/useSelection.ts` — `useSelectedNode`, `useSelectedEdge`.

**The seam + adapter (THE ONLY tldraw layer):**
- `src/canvas-adapter/canvas-renderer.ts` — the seam interface: `CanvasSelection`,
  `CanvasEvents {onNodeMove, onSelectionChange}`, `CanvasRendererProps`,
  `CanvasRenderer = FC<...>`. **No tldraw import.**
- `src/canvas-adapter/tldraw/ids.ts` — `nodeShapeId` (`an_`), `edgeShapeId`
  (`ae_`), `decodeEdgeId`.
- `src/canvas-adapter/tldraw/architecture-context.ts` — `NodeLookup` + reference-
  stable `ArchitectureNodeLookupContext`.
- `src/canvas-adapter/tldraw/architecture-node-util.tsx` — the ONE custom shape
  (`ArchitectureNodeUtil`) + the `TLGlobalShapePropsMap` augmentation +
  `ArchitectureNodeView` (reads selected/hovered via `useValue`, resolves the
  component from the registry).
- `src/canvas-adapter/tldraw/to-tldraw.ts` — `syncArchitectureToEditor`: runs in
  `editor.run(fn, { history: 'ignore' })`; deletes owned shapes; creates node
  shapes + arrows + two arrow bindings each; `sendToBack` on arrows.
- `src/canvas-adapter/tldraw/TldrawCanvas.tsx` — implements the seam. `onMount`:
  dark colorScheme; `registerAfterChangeHandler('shape')` → onNodeMove;
  `registerBeforeDeleteHandler` → blocks architecture-node deletion;
  `react('architecture-selection', ...)` → selection. `useEffect([editor,
  revision])` → `syncArchitectureToEditor` + `zoomToFit`. Uses refs for stable
  handlers. Renders `<Tldraw hideUi shapeUtils={SHAPE_UTILS} onMount={...}/>`
  inside the lookup context provider.
- `src/canvas-adapter/index.ts` — exports `{ TldrawCanvas as Canvas }` + seam
  types. **This is the only place the app reaches into the adapter.**

**App-facing canvas boundary (tldraw-free, via seam):**
- `src/canvas/ArchitectureCanvas.tsx` — subscribes to store; wires
  `onNodeMove → setNodePosition`, `onSelectionChange → setSelection`.

**UI shell (tldraw-free):**
- `src/components/ui/badge.tsx` — cva Badge.
- `src/components/layout/TopBar.tsx` — product mark + node/edge counts.
- `src/components/layout/StatusBanner.tsx` — parser error (red) / warnings (amber).
- `src/components/inspector/InspectorPanel.tsx` — read-only inspector
  (NodeInspector/EdgeInspector/EmptyState/Section/Field); reads `resolveShape`.
- `src/App.tsx` — shell: TopBar, StatusBanner, ArchitectureCanvas (absolute
  inset-0), InspectorPanel.
- `src/main.tsx` — composition root: `setupRenderer()`, `loadArchitecture(sample)`,
  and the HMR `import.meta.hot.accept('./assets/sample-architecture.json', …)`
  handler for in-place live-reload.

**Data + config + tooling:**
- `src/assets/sample-architecture.json` — 15 nodes, 14 edges, 1 group
  ("Core Services"); `metadata.name = "E-Commerce Platform"`. This is the file
  you edit to change what renders.
- `scripts/check-boundaries.mjs` — the decoupling guard.
- `src/index.css` — dark design tokens (Tailwind v4 `@import 'tailwindcss'` +
  `@theme inline`).
- `tsconfig.app.json` — paths, strict, noUncheckedIndexedAccess, resolveJsonModule,
  DOM.Iterable.
- `vite.config.ts` — `tailwindcss()` plugin + `@` alias.
- `README.md` — user-facing doc.

---

## 9. The primary use case: edit the file → see it in the UI

There is **no "tldraw file."** The editable source of truth is
`src/assets/sample-architecture.json`. Edit it and save; the canvas hot-updates
**in place** (camera preserved) via the HMR handler in `src/main.tsx`.

**Add a node:**
```json
{ "id": "payments", "type": "service", "label": "Payments Service", "x": 900, "y": 400 }
```
Valid `type` values (15): `service, database, cache, queue, kafka, redis,
apiGateway, loadBalancer, client, worker, storageBucket, externalApi, cdn,
cronJob, authService`. Unknown types degrade to a neutral fallback shape.
Optional per node: `width`, `height`, `status`, `metadata`.

**Add an edge:**
```json
{ "id": "e-order-payments", "from": "orderService", "to": "payments", "label": "charge" }
```
Optional: `style.line` (`solid`|`dashed`), `style.direction`
(`forward`|`both`|`none`), `metadata`.

**Remove** an element: delete its object from `nodes`/`edges`. An edge pointing at
a missing node id becomes a **dangling edge** → parser warning (amber banner),
and it's skipped at render. Duplicate ids = **fatal** parse error (red banner).

---

## 10. How to resume / verify on a fresh machine

```bash
cd /Users/saiteja/Developer/architecture-canvas
npm install
# If build/dev errors with rolldown-binding: npm install @rolldown/binding-darwin-arm64
npm run verify     # boundary check + typecheck — must be clean
npm run dev        # http://localhost:5173
```

Then **visually confirm** (the one open item): nodes render as dark cards with
accent + icon, arrows connect them, pan/zoom work, click selects (inspector
populates), drag moves a node and its edges follow, hover highlights.

---

## 11. Phase 2 readiness (what's intentionally stubbed for the future)

The pipeline is source-agnostic, so AI generation is purely additive:
```ts
const model = await generateArchitecture(prompt) // returns Architecture JSON
useArchitectureStore.getState().loadArchitecture(model)
```
Reserved (typed, inert) store slices already exist for `history`, `ai`, and
`layout`, so undo, AI, and auto-layout slot in without reshaping state.

---

## 12. Open items / next possible steps (NONE started — need user go-ahead)

- **Visual QA** of the rendered canvas (human step; see §10).
- **Unit tests for the pure layers** (`parser`, `models`, `registry` — the
  deterministic, headless-runnable core). I offered this earlier; the user hasn't
  confirmed. Do not start without a green light.
- Everything else is Phase 2+ and out of scope.

---

## 13. Working preferences that shaped this project (from the user's CLAUDE.md)

- SDE3/architect level — be direct, concise, lead with the answer, show code not
  prose. Think in trade-offs.
- Follow the existing repo style; composition over inheritance; small functions;
  meaningful names; no `console.log`/print debugging in committed code.
- Conventional commits (`feat:`, `fix:`, `refactor:`, …); focused PRs with a test
  plan. Commit/push only when explicitly asked.
- The user's workflow on this project: **plan → they verify → they say proceed.**
  Don't run ahead of that loop.
