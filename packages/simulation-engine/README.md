# @artimus/simulation-engine

Deterministic **analytical** simulation of request flow over an AAL architecture:
flow propagation + M/M/1 queueing → per-component utilization/latency and a system
summary (throughput, end-to-end latency, bottlenecks, saturation).

- **Deterministic & reproducible** — pure function of (document, workload). A
  seeded PRNG seam (`createRng`) is included for a future stochastic mode.
- Pure domain module — **no API/UI coupling**; consumes `@artimus/aal-spec` types.
- **Educational/design approximation, not production prediction.** See
  [`docs/simulation/SIMULATION_MODEL.md`](../../docs/simulation/SIMULATION_MODEL.md)
  for the model, assumptions, and limitations.

## Usage

```ts
import { simulateWorkload, simulateScenario } from '@artimus/simulation-engine'

const result = simulateWorkload(doc, { entryComponentId: 'c_client', arrivalRatePerSec: 2000 })
// result.summary.{ throughputRps, endToEndLatencyMs, saturated, bottleneckIds }
// result.components[] : { arrivalRateRps, utilization, responseTimeMs, status, ... }

// or run a named scenario from the document:
const r2 = simulateScenario(doc, doc.scenarios[0])
```

## CLI (dev)

```bash
npm run simulate --workspace packages/simulation-engine -- <ABSOLUTE_PATH>.aal.json [entryId] [rateRps]
# no entry/rate → uses the document's first scenario workload
```

Two modes: the analytical flow and queueing model, and a seeded discrete-event mode for bursts,
percentiles, and timed failures. See `docs/simulation/SIMULATION_MODEL.md`.
