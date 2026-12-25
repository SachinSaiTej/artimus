# Performance Baseline

Captured at the end of M7 (Phase 1). These are reference numbers, not hard
budgets — use them to catch regressions.

## Production bundle (`npm run build`)

| Asset | Raw | Gzip |
|---|---|---|
| `index.html` | ~0.49 kB | ~0.32 kB |
| CSS | ~32 kB | ~6.7 kB |
| JS — initial (dashboard, `index-*.js`) | ~348 kB | ~105 kB |
| JS — editor (lazy, `EditorApp-*.js`) | ~261 kB | ~81 kB |

*Updated 2026-12-25 (M8 slice 7).* The editor (React Flow, simulation engine,
panels) is loaded with `React.lazy` + dynamic `import()` only when an
architecture is opened, so the dashboard paints from the smaller initial chunk.
No chunk exceeds Vite's 500 kB warning. Before the split: one ~593 kB chunk (~180 kB gzip).

### Known regression risks / future wins
- ~~Code-split the editor~~ — done (M8). Keep new heavy deps (elkjs, image export)
  behind dynamic `import()` too.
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
