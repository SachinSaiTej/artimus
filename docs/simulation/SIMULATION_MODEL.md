# Simulation Model — Assumptions & Limitations (M4)

The M4 engine (`@artimus/simulation-engine`) answers a design question:
*given a workload, where does this architecture bottleneck, and what latency and
throughput result?* It is a **deterministic analytical model**, not a packet-level
simulator — fast enough to recompute on every edit, and reproducible by
construction.

## Inputs

- An **AAL document** (components + connections).
- A **workload**: an `entryComponentId` and an `arrivalRatePerSec` (from an AAL
  scenario, or passed directly).

## The model

### 1. Flow propagation (offered load, λ)
The entry rate flows along connections. For each request reaching a component,
every outgoing connection generates `callsPerRequest` downstream calls
(default **1**, overridable via `connection.config.callsPerRequest`):

- **Fan-out** replicates load to each dependency (a service calling a DB *and* a
  cache sends the full rate to both).
- **Fan-in** sums load (a DB called by two services sees the sum).

Load propagates along **all** connection types (sync, async, replication).

### 2. Per-component queueing (M/M/1 approximation)
Each component is a single service station:

- service time `S = processingLatencyMs` (default 0),
- capacity `μ = capacityRps` (if unset, the component is **uncapped** — a
  pass-through with no queueing, e.g. a client),
- utilization `ρ = λ / μ`,
- response time `Rc = S / (1 − ρ)`  (so wait `Wq = Rc − S = S·ρ/(1−ρ)`).

`ρ ≥ 1` ⇒ **overloaded**: the queue is unbounded, so `Rc` is reported as `∞`
(null). `ρ ≥ 0.8` (configurable) ⇒ **warning**.

### 3. End-to-end latency
The slowest **synchronous** path from the entry: sum of `Rc` along the longest
sync chain. **Async / replication edges decouple the caller** — they carry load
but do not add to end-to-end latency. If any node on that path is overloaded, the
end-to-end latency is `∞` (null).

### 4. Throughput
`entryRate` scaled by the tightest bottleneck: `throughput = entryRate · min(1, min 1/ρ)`
over capped components. A healthy system passes its full entry rate; a saturated
one is clamped to what its bottleneck admits.

## Assumptions

- **Steady state / open model.** Rates are averages; we don't model warm-up,
  bursts, or closed-loop feedback.
- **M/M/1 per station.** Poisson arrivals + exponential service, single server.
  Real components with parallelism or different service distributions will differ.
- **One call per edge per request** unless `callsPerRequest` says otherwise.
- **Independent stations.** No shared resources or contention across components.

## Limitations (today)

- No retries / timeouts / backpressure dynamics (connection `retries`,
  `timeoutMs` are not yet consumed).
- No failure injection — scenario `faults` are ignored until **M6**.
- No percentiles/variance — a single steady-state response time per component.
  A seeded discrete-event mode (the `seed` + `createRng` seam already exist) can
  add bursty arrivals and latency distributions later.
- **Cycles** are handled by ignoring back-edges (with a `CYCLE_DETECTED` warning),
  so a cyclic call graph yields a finite but approximate result.

## Determinism

Pure function of (document, workload, options). Same inputs ⇒ identical
`SimulationResult`. The `seed` is stored and reserved for the future stochastic
mode; it does not affect analytical output.

## Explanations (M8)

`@artimus/simulation-engine` exports the §13 explanation interface:

- `METRIC_DEFINITIONS` — label, symbol, unit, formula, description for every metric
  (shown as hover definitions on metric labels in the Simulate panel).
- `MODEL_ASSUMPTIONS` — the assumptions above as data (the panel's "Model assumptions").
- `explainComponent(doc, result, componentId, { faults })` → `ComponentEvidence`:
  inflows (which callers contribute how much load, with shares), the model formulas
  with this component's numbers substituted, and plain-language reasons (fan-in,
  overload + the fix, hot-running queueing multiplier, bottleneck rank, uncapped,
  unreachable). Derived after the run, so stored results are unchanged; pass the
  same `faults` the run used.

Select a component in Simulate mode to see its **Why / Load comes from / Calculation**.

## Availability & single points of failure (M9, AAL 1.1)

`computeAvailability(doc, entryId)` — a static design check, independent of load:

- Per-replica availability A = `config.availability`, else the catalogue default (flagged *assumed*).
- Effective availability with r = `config.replicas` independent replicas and perfect failover:
  **A_eff = 1 − (1 − A)^r**.
- A request needs every component reached over **synchronous** connections from the entry
  (fan-out calls all of them), so **system availability = Π A_eff** over that set.
  Async/replication connections decouple the caller and are excluded; so are clients
  (the user's device) and group/boundary components.
- **SPOF** = a component in that set with one replica. Report includes nines
  (−log10(1 − A)), downtime/year, and the weakest link.
- Limits: assumes independent failures (no correlated AZ/region outages), instant
  failover, and no partial degradation. Shown in the Simulate panel's **Availability** card;
  SPOFs are tagged on the canvas.

