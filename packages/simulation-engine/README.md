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

Status: **Milestone 4** — analytical flow + queueing model. A seeded
discrete-event mode (bursts, variance, failure dynamics) can be added later and
pairs with M6 failure injection.
