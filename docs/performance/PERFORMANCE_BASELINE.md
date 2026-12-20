# Performance Baseline

Captured at the end of M7 (Phase 1). These are reference numbers, not hard
budgets — use them to catch regressions.

## Production bundle (`npm run build`)

| Asset | Raw | Gzip |
|---|---|---|
| `index.html` | ~0.49 kB | ~0.32 kB |
| CSS | ~32 kB | ~6.7 kB |
| JS (single chunk) | ~575 kB | ~176 kB |

The JS bundle is dominated by React, React Flow (`@xyflow/react`), and the
lucide icon set. It exceeds Vite's 500 kB warning threshold but ships as one
cacheable chunk; gzip (~176 kB) is the number that matters over the wire.

### Known regression risks / future wins
- **Code-split the editor** from the dashboard with `React.lazy` + dynamic
  `import()` so the landing view doesn't pull in React Flow.
- **Tree-shake lucide** — already importing named icons (good); verify the
  bundler isn't pulling the full set.
- Raise the chunk-size warning threshold only after splitting, not to silence it.

## Runtime model

- **Simulation is analytical and synchronous.** One `simulateWorkload` call is
  O(components + connections) over a topologically ordered graph — microseconds
  for the sample (9 components), and comfortably interactive for graphs in the
  hundreds.
- **The load sweep** runs ~N simulations across a rate range; cost scales
  linearly with the sweep's sample count × graph size. Still sub-frame for the
  sample.
- **Editor interactions** (drag, connect, select) are React Flow's; the AAL
  document mirror updates are O(graph) and recompute validation on each change.

## How to re-measure

```bash
npm run build              # bundle sizes printed by Vite
npm run verify             # typecheck + tests across workspaces
```

For a deeper look, run `npx vite-bundle-visualizer` against `apps/web`.
