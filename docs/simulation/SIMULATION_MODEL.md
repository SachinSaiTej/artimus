# Simulation Model — Assumptions & Limitations

The engine (`@artimus/simulation-engine`) answers a design question:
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
  bursts, or closed-loop feedback. Changing traffic needs stochastic mode.
- **M/M/1 per station.** Poisson arrivals + exponential service, single server.
  Real components with parallelism or different service distributions will differ.
- **Regions and zones** (below) add the only network time there is; `latencyMs` on a connection is not used.
- **One call per edge per request** unless `callsPerRequest` says otherwise. Request types
  (below) limit which edges a request follows at all.
- **Independent stations.** No shared resources or contention across components.

## Limitations (today)

- Retries are a steady-state estimate and circuit breakers a yes/no check (see
  *Retries, circuit breakers, and optional dependencies*). Nothing here changes over time.
- Failures are always on for the whole run. Timed failures need stochastic mode.
- A request fails when a synchronous call it makes reaches something that is down, unless the
  connection is `optional`. `summary.outage` has the share that fails and what is down; throughput
  counts only answered requests. Load on the other components is not reduced for it.
- No percentiles/variance — a single steady-state response time per component.
  Stochastic mode, below, has them.
- **Cycles** are handled by ignoring back-edges (with a `CYCLE_DETECTED` warning),
  so a cyclic call graph yields a finite but approximate result.

## Determinism

Pure function of (document, workload, options). Same inputs ⇒ identical
`SimulationResult`. The `seed` is stored and reserved for the future stochastic
mode; it does not affect analytical output.

## Explanations

`@artimus/simulation-engine` exports the explanation interface:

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

## Availability & single points of failure (AAL 1.1)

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
- Limits: assumes independent failures (losing a zone or region is a failure you add, not part of this number), instant
  failover, and no partial degradation. Shown in the Simulate panel's **Availability** card;
  SPOFs are tagged on the canvas.


## Cost (AAL 1.2)

`estimateCost(doc, workload)` gives USD per month, for **comparing designs, not
predicting a bill**. Built-in prices are rounded AWS list prices for US East
(N. Virginia), on demand, checked 2026-12-29 against AWS's public price list. The
table with a source per type is `PRICE_TABLE` in `packages/simulation-engine/src/cost.ts`.

- **Priced per instance:** instances × monthly price (730 hours). `capacityRps` is the
  component's total, so instances = max(`replicas`, `capacityRps` ÷ the catalogue's
  default capacity, rounded up). Load balancers grow by themselves: `replicas` only.
- **Priced by request** (CDN, object storage, serverless, DNS, and part of the load
  balancer): requests per month × price per million. The simulated rate is taken as
  the peak and the monthly average as **a third** of it. Serverless also pays for
  `processingLatencyMs` at 512 MB.
- `config.monthlyCostUsd` replaces the estimate for the whole component.
- Clients and grouping boxes are free. Types without a price are listed and left out
  of the total.
- Not included: storage size, data transfer, support, discounts. Injected failures and
  retries caused by them do not change the cost.

## Challenge grading

`challengeRuns` + `gradeChallenge` in `packages/simulation-engine/src/challenge.ts`. The
six challenges are data in `apps/web/src/challenges/challenges.ts`.

- **Measured:** p99 latency and error rate from three stochastic runs of 20 simulated
  seconds (shorter for very busy designs) with fixed seeds. The worst run counts.
- **Calculated:** no overloaded component, availability, and cost, as described above.
- **Fixed:** processing latency, availability, and prices come from the catalogue;
  values in the document are ignored, and a cleared capacity means the default. Request types,
  autoscaling, regions, and zones are left out.
- **Hit rate:** at most 90% for a cache or CDN, read from `callsPerRequest` behind it.
- **Required parts** must be reached by a minimum share of the incoming requests. Where
  the user's answer depends on the part, only synchronous, non-optional calls count.
- A sample solution is the template of the same system plus the changes the rules need.
  Tests check that all six pass and that Client → Service → Database fails.

## Stochastic mode (discrete-event)

Opt-in from the Simulate panel (**Analytical | Stochastic**). It runs in a Web
Worker (`apps/web/src/editor/stochastic.worker.ts`, ~9 kB) and only when you
press **Run**, because a run takes up to ~2 s. Engine entry point:
`simulateStochastic(doc, workload, options)` in `packages/simulation-engine`.

| Aspect | Rule |
|---|---|
| Arrivals | Poisson at the entry, rate = workload arrival rate, changing over the run if `traffic` says so |
| Station | Capped component = M/M/c: `c = max(1, round(capacityRps × S/1000))` workers, exponential service with mean `c / capacityRps`, so total capacity is exactly `capacityRps` (mean ≈ S). Uncapped = pure delay with mean S |
| Queue | FIFO. `queueCapacity` bounds the waiting line; arrivals beyond it are **dropped** (request fails). Unset = unbounded |
| Fan-out | After its own service a request calls each dependency. `callsPerRequest` is sampled: 2.3 ⇒ 2 calls plus a 3rd with probability 0.3; 0.05 ⇒ a call 5% of the time |
| Sync vs async | Synchronous calls run in parallel and the caller waits for all of them. Asynchronous calls are fire-and-forget: they load the target but never add latency or errors upstream |
| Workers | Freed after their own service (non-blocking servers); they do not wait on downstream calls |
| Failures | A synchronous call that is dropped, hits an outage, or times out is retried if the connection allows it. When no try is left the caller fails, all the way to the end user, unless the connection is `optional` |
| Timeouts | Connection `timeoutMs`, per try: the caller gives up; the downstream work still runs (and still loads the target) |
| Faults | Same four kinds as analytical. Optional `startSeconds` / `durationSeconds` window; without one a fault lasts the whole run. Capacity degradation scales service time by `1 / remainingFraction`; latency increase applies `× factor + addMs` |
| Run | Default 60 s simulated, first 10% excluded from metrics (warm-up), 1 s time-series buckets. Seeded (mulberry32); same seed ⇒ identical result |
| Budget | Up to 3 M events. If a run would exceed it, the duration is shortened (never below 5 s) with a `STOCHASTIC_SHORTENED` warning; a hard stop adds `STOCHASTIC_EVENT_CAP` |

**Outputs**: throughput, error rate, dropped requests, timed-out calls,
end-to-end latency mean/p50/p95/p99/max (successful requests, nearest-rank
percentiles), per-component workers / utilization (busy time ÷ (c × window)) /
latency percentiles / mean and max queue depth / drops / failures, and
per-second series of throughput, error rate, p50/p95/p99 and queue depth. The
result type extends the analytical `SimulationResult`, so the canvas heat
overlay works unchanged.

### How it differs from the analytical engine (expected)

- **Utilization and throughput agree** (tested: within 0.03 ρ and about 2 rps).
- **Mean latency agrees on single-worker (M/M/1) chains** (tested: within 7%).
- **Latency is usually lower than analytical** on real templates, for two reasons:
  - the analytical model treats every component as one server with service time S;
    M/M/c with many workers queues far less at the same ρ;
  - analytical end-to-end latency puts every synchronous edge on the path, while
    the stochastic run only calls a dependency as often as `callsPerRequest` says.
- **Overload behaves differently:**
  - analytical reports ∞ latency at ρ ≥ 1;
  - stochastic shows a queue growing for the length of the run (unbounded), or
    drops plus errors (bounded).

## Request types, changing traffic, and autoscaling (AAL 1.3)

A design that uses none of these gives exactly the results it gave before they existed.

### Request types

`requestTypes` on the document: each has a name, a `share` (a weight; 90 and 10 mean 90% and 10%), and
the `connectionIds` it uses. Without types, every request uses every connection.

- **Analytical:** each type's part of the rate follows its own connections, and the loads are added up per component. Throughput is worked out per type, from the bottlenecks on its own path, and added up. End-to-end latency is that of the slowest type.
- **Stochastic:** each arriving request is given a type at random by share. Everything it causes, asynchronous work included, follows that type's connections.
- A type counts as a path of its own, so two types that cross in opposite directions are not a cycle.
- Types with share 0 are left out. `REQUEST_TYPE_STOPS_AT_ENTRY` warns when a type uses no connection that starts where traffic enters.
- Availability counts every component on any synchronous path, whichever types use it.

### Changing traffic (stochastic mode only)

`workload.traffic`: a `shape` and a `peakMultiplier` (default 3). `arrivalRatePerSec` is the quiet rate.

| Shape | Rate over the run |
|---|---|
| `steady` | Constant |
| `spike` | The middle third of the run is at the peak, from one moment to the next |
| `day` | Rises to the peak at the middle of the run and falls again: `1 + (peak − 1) × sin²(π × progress)` |

Arrivals stay random (Poisson) around that rate. Averages over such a run hide the busy part, so a
component's status and colour come from its **busiest 5 seconds**.

### Autoscaling

`config.autoscaling` on a component: `minReplicas`, `maxReplicas`, `targetUtilization`, `startupSeconds`.
`{}` = from the configured replicas up to 4 times as many, 0.7, and 30 seconds.

- `capacityRps` belongs to the configured `replicas`, so one copy handles `capacityRps ÷ replicas`.
- **Stochastic:** every 5 seconds, wanted copies = running copies × load ÷ target load, rounded up (the rule Kubernetes uses; within 10% of the target nothing changes). New copies work after `startupSeconds`. Copies are removed only when none of the last 30 seconds needed them, and running work is finished first.
- **Analytical:** the number of copies it settles at for the given rate.
- **Cost:** the copies needed at the average rate, a third of the simulated one, as for prices by request. **Availability** counts the minimum copies.

### How do I fix this?

`possibleFixes` proposes changes by fixed rules, each one is simulated with the same traffic, seed, and
failures, and `rankFixes` shows at most three that clearly helped: over 1 percentage point more requests
answered, or latency at least 10% lower.

| Proposed | When |
|---|---|
| More copies, sized for 70% load | A component is at 80% load or more. Also all of them together when there are several |
| Autoscaling | The same, with changing traffic |
| A cache in front | The component stores data and a service calls it directly. Assumes 80% of requests are found in the cache |
| No retries, a circuit breaker, carrying on without the answer | More than 5% of the calls on a connection fail. Databases and object storage are never made optional |

They change what the simulator knows about, which is not everything: a cache may serve old data, and
copies of a database do not help writes. That is why each one says what it assumes.

## Regions and zones (AAL 1.4)

A design without them gives exactly the results it gave before they existed.

**Where copies run.** A component's `replicas` are spread evenly over the zones and regions it is in, in
the order of the document: 4 copies in 3 zones are 2, 1, and 1. In no zone or region, it is never lost.

**Losing one** (`zone_outage`, `region_outage`; a region takes its zones along):

- `capacityRps` belongs to all replicas, so losing 1 of 3 copies leaves two thirds of it. The whole load goes to the copies that are left.
- With no copy left, the component is down, as in a component outage, unless it has a standby copy (below).
- **Autoscaling** starts new copies in the places that are left: after `startupSeconds` in stochastic mode, already settled in analytical mode.
- **Stochastic:** the failure can start and end during the run. Work that had started in a lost copy still finishes, waiting work moves to the other copies, and copies are back at once when the zone returns.

**Distance.** A call that leaves its zone takes `betweenZonesMs` longer (default 1), and one that leaves its
region `betweenRegionsMs` (default 60). Both are for the way there and back together.

- A call stays in the caller's region when the target has a copy there. Within the region it goes to any copy, so between two components in the same 3 zones, 2 of 3 calls change zone.
- A component placed directly in a region, or in none, adds no delay between zones. A component in no region at all, such as the client, adds none.
- **Analytical** adds the average delay to the path, and counts it towards timeouts. **Stochastic** picks a copy per call; the call arrives later, and the target's own numbers do not include the travel time.

**Standby copies** (AAL 1.5, `config.standby`). A component can have a copy waiting in another region. It takes
over when no copy is left at home, with the component's full capacity:

- **Analytical** shows the state after the switch. Calls to and from it take the time between regions where that applies.
- **Stochastic:** the component is down for `switchSeconds` (default 60), counted from the loss, and then runs in the standby region. When its own region returns, it moves back without another interruption.
- **Disaster recovery** adds it up: the design is down for as long as the slowest switch on the path that requests wait for, because all of them switch at the same time. Data written in the last `lagSeconds` (default 5) is lost, for databases, caches, storage, queues, and streams.
- A standby copy whose region is lost too does nothing. A component outage does not start one: a bug or a bad release is the same everywhere.
- It costs as much again as what runs all the time. Prices per request do not double.

Products and clouds change nothing here: they are names.

**Not included:** the price of traffic
between zones, and copies of a database that only take reads.

## Retries, circuit breakers, and optional dependencies (AAL 1.2)

Settings on a **synchronous** connection (`config`). Asynchronous connections ignore them, because nobody waits.

| Setting | Meaning | Default |
|---|---|---|
| `timeoutMs` | How long one try may take | waits forever |
| `retries` | Extra tries after a timeout, drop, or outage (at most 10 are simulated) | 0 |
| `retryBackoffMs` | Wait before the first retry; doubles each time, with 50–100% jitter | 100 |
| `optional` | The caller carries on without this answer when it fails | off |
| `circuitBreaker` | `failureThreshold`, `windowSeconds`, `minimumCalls`, `openSeconds` | off; `{}` = 0.5, 5, 20, 5 |

**Stochastic mode** plays all of it out over time:
- Abandoned tries stay in the dependency's queue and keep using its capacity. That is what makes a retry storm outlast the outage that started it.
- A breaker counts failed tries over a sliding window. Open, it rejects calls at once, and a rejected call is not retried. After `openSeconds` a single test call decides whether it closes.
- Results add retries, rejected calls, requests answered without an optional part, and per-connection outcomes with the times each breaker was open.
- An outage counts as an instant failure, not a hang. To see hanging calls, raise the latency instead.

**Analytical mode** estimates the steady state:
- Chance that a try fails: `p = 1 − (1 − e^(−timeout / R)) × (1 − failure of the target)`, where R is the target's response time with its dependencies. A dependency whose queue only grows makes every call late.
- Tries per call: `1 + p + … + p^retries`. More tries raise the load and so p; the calculation repeats, only ever upwards, until it settles.
- `RETRY_OVERLOAD` warns when a component copes with its normal load but not with the retries. `BREAKER_WOULD_OPEN` says a breaker would trip; its retries are then left out.

**Availability:** optional connections are not on the critical path.

Try it with `examples/retry-storm.aal.json`.

## Whole project

The project view simulates all services together, in averages for steady traffic.

- **Path by path.** Each request is followed the way the project view shows it: through its own design,
  into the APIs it calls, and by messages into every consumer. Loads of all paths are added up per
  component, and the queueing formula above gives utilization and response time. A service drawn by hand
  has no known APIs, so its traffic takes every connection, as in the simulation of a single design.
- **Messages once per request.** A request sets off each message at most once, also when several places
  in the code could send it. With a share below 100%, it is sent that often when it could be.
- **Answer after**: the slowest way through calls that wait. **All done after**: with everything the
  request set off. A topic that comes round again is counted once.
- **Handled**: limited by the busiest component the caller waits for. An overloaded consumer does not slow
  the caller down, but then not everything gets done.
- **A service that is down** fails every call that waits for it, unless the connection is optional; what
  comes after the failed call does not happen. Messages for it wait.
- **Shared parts**: a broker or an outside system with the same name is one and the same for all services.
- **Not counted**: retries, timeouts, circuit breakers, scheduled jobs, traffic that changes, and an
  API that was not found in the other service (this one is said).
