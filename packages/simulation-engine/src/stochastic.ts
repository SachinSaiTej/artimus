/**
 * Stochastic, request-level discrete-event simulation (DES).
 *
 * Model (decided in grilling round 6, see docs/simulation/SIMULATION_MODEL.md):
 *  - Poisson arrivals at the entry; one seeded PRNG ⇒ identical results per seed.
 *  - Each capped component is an M/M/c station: c = max(1, round(capacity × S)),
 *    exponential service with mean c / capacity (≈ S), so total capacity is exactly
 *    `capacityRps`. Uncapped components are pure delays with mean S.
 *  - `queueCapacity` bounds the waiting line; arrivals beyond it are dropped.
 *  - After its own service a request calls its dependencies. `callsPerRequest` is
 *    sampled (2.3 ⇒ 2 calls, plus a 3rd with probability 0.3). Synchronous calls
 *    run in parallel and the caller waits for all of them; asynchronous calls are
 *    fire-and-forget. Workers are freed after their own service (non-blocking).
 *  - A synchronous call that is dropped, hits an outage, or takes longer than
 *    `timeoutMs` is tried again up to `retries` times. The wait before a retry
 *    doubles each time, with jitter. Abandoned tries keep running and keep
 *    loading the target: that is how retry storms start.
 *  - When every try failed, the caller fails too (up to the end user), unless the
 *    connection is `optional`: then it carries on without the answer.
 *  - A `circuitBreaker` rejects calls to a failing dependency for a while (breaker.ts).
 *  - Faults may carry a time window (startSeconds / durationSeconds) to show
 *    degradation and recovery over time.
 *  - Metrics exclude a warm-up period; time series cover the whole run.
 */
import type { AalComponent, AalDocument, AalScenario, AalWorkload } from '@artimus/aal-spec'
import { CircuitBreaker } from './breaker'
import { EventQueue, type TimedEvent } from './event-queue'
import { Fifo } from './fifo'
import type { Fault } from './faults'
import { buildGraph, topologicalOrder, type SimEdge } from './graph'
import { createRng, type Rng } from './rng'
import type {
  ComponentMetrics,
  ComponentStatus,
  SimulationResult,
  SimulationSummary,
  SimulationWarning,
} from './types'

export interface StochasticOptions {
  seed?: number
  /** Simulated seconds (default 60). May be shortened to respect `maxEvents`. */
  durationSeconds?: number
  /** Fraction of the run excluded from metrics (default 0.1). */
  warmupFraction?: number
  /** Time-series bucket width in seconds (default 1). */
  bucketSeconds?: number
  /** Hard cap on processed events (default 3,000,000). */
  maxEvents?: number
  warningUtilization?: number
  faults?: Fault[]
}

export interface LatencyStats {
  meanMs: number
  p50Ms: number
  p95Ms: number
  p99Ms: number
  maxMs: number
}

export interface StochasticComponentMetrics extends ComponentMetrics {
  /** Parallel workers (c) in the M/M/c station; null when uncapped. */
  workers: number | null
  /** Successful completions per second. */
  completedRps: number
  /** Requests dropped because the queue was full. */
  dropped: number
  /** Requests that failed here (dropped, down, or a dependency failed). */
  failed: number
  meanQueueDepth: number
  maxQueueDepth: number
  latency: LatencyStats | null
}

export interface StochasticSummary extends SimulationSummary {
  offeredRequests: number
  completedRequests: number
  failedRequests: number
  /** failed / offered over the measured window. */
  errorRate: number
  droppedRequests: number
  timedOutCalls: number
  /** Extra tries made after a failed one. */
  retriedCalls: number
  /** Calls a circuit breaker rejected without making them. */
  rejectedCalls: number
  /** Successful requests that went without at least one optional dependency. */
  degradedRequests: number
  /** End-to-end latency of successful requests. */
  latency: LatencyStats | null
}

/** What happened on one synchronous connection. */
export interface ConnectionOutcome {
  connectionId: string
  /** Tries made, including retries. */
  calls: number
  failed: number
  timedOut: number
  retries: number
  /** Rejected by the circuit breaker. */
  rejected: number
  /** When the breaker was open, over the whole run. Absent without a breaker. */
  breakerOpen?: { fromSeconds: number; toSeconds: number }[]
}

export interface TimeBucket {
  /** Bucket start (s). */
  t: number
  /** Successful end-to-end completions per second. */
  throughputRps: number
  errorRate: number
  p50Ms: number | null
  p95Ms: number | null
  p99Ms: number | null
  /** Retries started in this second-slice, per second. */
  retriesPerSecond: number
}

export interface StochasticResult extends SimulationResult {
  mode: 'stochastic'
  summary: StochasticSummary
  components: StochasticComponentMetrics[]
  outcomes: ConnectionOutcome[]
  simulatedSeconds: number
  warmupSeconds: number
  eventsProcessed: number
  timeSeries: {
    bucketSeconds: number
    buckets: TimeBucket[]
    /** Queue depth sampled at the end of each bucket, per component. */
    queueDepth: Record<string, number[]>
  }
}

const DEFAULT_DURATION_SECONDS = 60
const DEFAULT_WARMUP_FRACTION = 0.1
const DEFAULT_MAX_EVENTS = 3_000_000
const DEFAULT_WARNING_UTILIZATION = 0.8
const MIN_DURATION_SECONDS = 5
/** Measured ≈1.35 events per call on the bundled templates; 1.5 leaves headroom. */
const EVENTS_PER_CALL = 1.5

/* ----------------------------------------------------------------- stations */

interface Station {
  component: AalComponent
  /** null ⇒ uncapped (infinite servers). */
  workers: number | null
  meanServiceMs: number
  busy: number
  queue: Fifo<Call>
  outgoing: SimEdge[]
  // stats (measured window only, except the queue samples)
  arrivals: number
  completed: number
  dropped: number
  failed: number
  busyTimeMs: number
  queueArea: number
  maxQueue: number
  lastChange: number
  responseTimes: number[]
}

interface Call {
  station: Station
  /** The dependency of the caller this is a try for; null when nobody waits. */
  dependency: Dependency | null
  /** Sync calls still outstanding. */
  pending: number
  start: number
  settled: boolean
  /** True once the parent has been told the outcome (completion or timeout). */
  reported: boolean
  root: boolean
  /** An optional dependency failed here or further down. */
  degraded: boolean
  /** Decides whether an open breaker closes again. */
  trial: boolean
}

/** One synchronous answer a call needs; may take several tries. */
interface Dependency {
  parent: Call
  edge: SimEdge
  target: Station
  tries: number
}

type SimEvent =
  | (TimedEvent & { kind: 'arrival' })
  | (TimedEvent & { kind: 'serviceDone'; call: Call; serviceMs: number })
  | (TimedEvent & { kind: 'timeout'; call: Call })
  | (TimedEvent & { kind: 'retry'; dependency: Dependency })
  | (TimedEvent & { kind: 'sample' })

function workersFor(component: AalComponent): { workers: number | null; meanServiceMs: number } {
  const cap = component.config.capacityRps
  const s = component.config.processingLatencyMs
  const serviceMs = typeof s === 'number' && s >= 0 ? s : 0
  if (typeof cap !== 'number' || cap <= 0) return { workers: null, meanServiceMs: serviceMs }
  const workers = Math.max(1, Math.round((cap * serviceMs) / 1000))
  return { workers, meanServiceMs: (workers * 1000) / cap }
}

function exponential(rng: Rng, mean: number): number {
  if (mean <= 0) return 0
  return -Math.log(1 - rng()) * mean
}

function sampleCalls(rng: Rng, perRequest: number): number {
  const whole = Math.floor(perRequest)
  return whole + (rng() < perRequest - whole ? 1 : 0)
}

export function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0
  const rank = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))
  return sorted[rank]!
}

function latencyStats(samples: number[]): LatencyStats | null {
  if (samples.length === 0) return null
  const sorted = Float64Array.from(samples).sort()
  const arr = Array.from(sorted)
  let sum = 0
  for (const v of arr) sum += v
  return {
    meanMs: sum / arr.length,
    p50Ms: percentile(arr, 50),
    p95Ms: percentile(arr, 95),
    p99Ms: percentile(arr, 99),
    maxMs: arr[arr.length - 1]!,
  }
}

/* -------------------------------------------------------------- fault windows */

interface ActiveWindow {
  startMs: number
  endMs: number
}

function windowOf(fault: Fault): ActiveWindow {
  const startMs = Math.max(0, fault.startSeconds ?? 0) * 1000
  const endMs = fault.durationSeconds === undefined ? Infinity : startMs + fault.durationSeconds * 1000
  return { startMs, endMs }
}

class FaultClock {
  private readonly byTarget = new Map<string, { fault: Fault; window: ActiveWindow }[]>()

  constructor(faults: Fault[]) {
    for (const fault of faults) {
      const list = this.byTarget.get(fault.targetId) ?? []
      list.push({ fault, window: windowOf(fault) })
      this.byTarget.set(fault.targetId, list)
    }
  }

  private active(targetId: string, t: number): Fault[] {
    const list = this.byTarget.get(targetId)
    if (!list) return []
    return list.filter(({ window }) => t >= window.startMs && t < window.endMs).map(({ fault }) => fault)
  }

  componentDown(id: string, t: number): boolean {
    return this.active(id, t).some((f) => f.kind === 'component_outage')
  }

  connectionDown(id: string, t: number): boolean {
    return this.active(id, t).some((f) => f.kind === 'connection_outage')
  }

  /** Mean service time at time t after capacity / latency faults. */
  serviceMean(station: Station, t: number): number {
    let mean = station.meanServiceMs
    for (const fault of this.active(station.component.id, t)) {
      if (fault.kind === 'latency_increase') mean = mean * (fault.factor ?? 1) + (fault.addMs ?? 0)
      if (fault.kind === 'capacity_degradation' && station.workers !== null) {
        mean = fault.remainingFraction > 0 ? mean / fault.remainingFraction : Infinity
      }
    }
    return mean
  }
}

/* ------------------------------------------------------------------ simulator */

/** Run the stochastic simulation for an explicit workload. */
export function simulateStochastic(
  doc: AalDocument,
  workload: AalWorkload,
  options: StochasticOptions = {},
  scenarioId = 'adhoc',
): StochasticResult {
  const seed = options.seed ?? 0
  const rng = createRng(seed)
  const warningUtilization = options.warningUtilization ?? DEFAULT_WARNING_UTILIZATION
  const maxEvents = options.maxEvents ?? DEFAULT_MAX_EVENTS
  const bucketSeconds = options.bucketSeconds ?? 1
  const faults = options.faults ?? []
  const clock = new FaultClock(faults)
  const graph = buildGraph(doc)
  const warnings: SimulationWarning[] = [...graph.warnings]
  const entry = workload.entryComponentId
  const rate = workload.arrivalRatePerSec

  const stations = new Map<string, Station>()
  for (const component of doc.components) {
    stations.set(component.id, {
      component,
      ...workersFor(component),
      busy: 0,
      queue: new Fifo(),
      outgoing: [],
      arrivals: 0,
      completed: 0,
      dropped: 0,
      failed: 0,
      busyTimeMs: 0,
      queueArea: 0,
      maxQueue: 0,
      lastChange: 0,
      responseTimes: [],
    })
  }

  if (!stations.has(entry)) {
    warnings.push({
      code: 'UNKNOWN_ENTRY',
      message: `Workload entry component '${entry}' does not exist.`,
      entityIds: [entry],
    })
  }

  const { order, backEdges } = stations.has(entry)
    ? topologicalOrder(graph, entry)
    : { order: [] as string[], backEdges: new Set<string>() }
  if (backEdges.size > 0) {
    warnings.push({
      code: 'CYCLE_DETECTED',
      message: 'Architecture contains a cycle; back-edges were ignored.',
      entityIds: [...backEdges],
    })
  }
  for (const [id, station] of stations) {
    station.outgoing = (graph.outgoing.get(id) ?? []).filter((e) => !backEdges.has(e.id))
  }

  // Event budget: shorten the run (never below MIN_DURATION_SECONDS) when needed.
  let callsPerSecond = 0
  {
    const load = new Map<string, number>([[entry, rate]])
    for (const id of order) {
      const incoming = load.get(id) ?? 0
      callsPerSecond += incoming
      for (const edge of stations.get(id)?.outgoing ?? []) {
        load.set(edge.to, (load.get(edge.to) ?? 0) + incoming * edge.callsPerRequest)
      }
    }
  }
  const requestedSeconds = options.durationSeconds ?? DEFAULT_DURATION_SECONDS
  const affordableSeconds = callsPerSecond > 0 ? maxEvents / (callsPerSecond * EVENTS_PER_CALL) : Infinity
  const plannedSeconds = Math.max(MIN_DURATION_SECONDS, Math.min(requestedSeconds, Math.floor(affordableSeconds)))
  if (plannedSeconds < requestedSeconds) {
    warnings.push({
      code: 'STOCHASTIC_SHORTENED',
      message: `Simulated ${plannedSeconds}s instead of ${requestedSeconds}s to stay within the event budget (${(callsPerSecond * EVENTS_PER_CALL).toFixed(0)} events/s).`,
      entityIds: [],
    })
  }
  const endMs = plannedSeconds * 1000
  const warmupMs = endMs * (options.warmupFraction ?? DEFAULT_WARMUP_FRACTION)

  const queue = new EventQueue<SimEvent>()
  let seq = 0
  let now = 0
  type Unsequenced<T> = T extends unknown ? Omit<T, 'seq'> : never
  const schedule = (event: Unsequenced<SimEvent>): void => {
    queue.push({ ...event, seq: seq++ } as SimEvent)
  }

  // End-to-end and time-series accounting.
  const bucketMs = bucketSeconds * 1000
  const bucketCount = Math.ceil(endMs / bucketMs)
  const bucketOk = new Array<number>(bucketCount).fill(0)
  const bucketFail = new Array<number>(bucketCount).fill(0)
  const bucketLatencies: number[][] = Array.from({ length: bucketCount }, () => [])
  const queueSamples: Record<string, number[]> = {}
  for (const id of stations.keys()) queueSamples[id] = []
  const e2eLatencies: number[] = []
  let offered = 0
  let completedRoots = 0
  let failedRoots = 0
  let timedOutCalls = 0
  let retriedCalls = 0
  let rejectedCalls = 0
  let degradedRoots = 0
  const bucketRetries = new Array<number>(bucketCount).fill(0)
  const breakers = new Map<string, CircuitBreaker>()
  const outcomes = new Map<string, ConnectionOutcome>()
  for (const station of stations.values()) {
    for (const edge of station.outgoing) {
      if (edge.type !== 'synchronous') continue
      outcomes.set(edge.id, { connectionId: edge.id, calls: 0, failed: 0, timedOut: 0, retries: 0, rejected: 0 })
      if (edge.breaker) breakers.set(edge.id, new CircuitBreaker(edge.breaker))
    }
  }

  const measured = (t: number) => t >= warmupMs

  /** Advance time-weighted stats for a station before its busy/queue state changes. */
  const touch = (station: Station): void => {
    const from = Math.max(station.lastChange, warmupMs)
    const to = Math.min(now, endMs)
    if (to > from) {
      const busy = station.workers === null ? 0 : station.busy
      station.busyTimeMs += busy * (to - from)
      station.queueArea += station.queue.length * (to - from)
    }
    station.lastChange = now
  }

  const settle = (call: Call, ok: boolean): void => {
    if (call.settled) return
    call.settled = true
    const station = call.station
    if (measured(call.start)) {
      if (ok) {
        station.completed++
        station.responseTimes.push(now - call.start)
      } else station.failed++
    }
    if (call.root) {
      const bucket = Math.min(bucketCount - 1, Math.floor(call.start / bucketMs))
      if (ok) {
        bucketOk[bucket]!++
        bucketLatencies[bucket]!.push(now - call.start)
      } else bucketFail[bucket]!++
      if (measured(call.start)) {
        if (ok) {
          completedRoots++
          if (call.degraded) degradedRoots++
          e2eLatencies.push(now - call.start)
        } else failedRoots++
      }
    }
    report(call, ok)
  }

  const report = (call: Call, ok: boolean): void => {
    if (call.reported || !call.dependency) return
    call.reported = true
    const { parent, edge, tries } = call.dependency
    breakers.get(edge.id)?.report(now, ok, call.trial)
    const outcome = outcomes.get(edge.id)!
    if (!ok && measured(now)) outcome.failed++
    if (parent.settled) return
    if (ok) {
      parent.degraded ||= call.degraded
      finishDependency(call.dependency, true)
    } else if (tries <= edge.retries) {
      const wait = edge.retryBackoffMs * 2 ** (tries - 1)
      schedule({ kind: 'retry', time: now + wait * (0.5 + rng() / 2), dependency: call.dependency })
    } else finishDependency(call.dependency, false)
  }

  const finishDependency = ({ parent, edge }: Dependency, ok: boolean): void => {
    if (parent.settled) return
    if (!ok && !edge.optional) {
      settle(parent, false)
      return
    }
    if (!ok) parent.degraded = true
    if (--parent.pending === 0) settle(parent, true)
  }

  const tryDependency = (dependency: Dependency): void => {
    if (dependency.parent.settled) return // the caller already failed for another reason
    const { edge, target } = dependency
    const outcome = outcomes.get(edge.id)!
    const permission = breakers.get(edge.id)?.ask(now) ?? 'pass'
    if (permission === 'reject') {
      if (measured(now)) {
        rejectedCalls++
        outcome.rejected++
      }
      finishDependency(dependency, false)
      return
    }
    dependency.tries++
    if (dependency.tries > 1) {
      bucketRetries[Math.min(bucketCount - 1, Math.floor(now / bucketMs))]!++
      if (measured(now)) {
        retriedCalls++
        outcome.retries++
      }
    }
    if (measured(now)) outcome.calls++
    startCall(target, dependency, edge, permission === 'trial')
  }

  const beginService = (call: Call): void => {
    const station = call.station
    const serviceMs = exponential(rng, clock.serviceMean(station, now))
    if (!Number.isFinite(serviceMs)) {
      settle(call, false)
      return
    }
    touch(station)
    station.busy++
    schedule({ kind: 'serviceDone', time: now + serviceMs, call, serviceMs })
  }

  const startCall = (station: Station, dependency: Dependency | null, edge: SimEdge | null, trial = false): void => {
    const call: Call = { station, dependency, pending: 0, start: now, settled: false, reported: false, root: edge === null, degraded: false, trial }
    if (measured(now)) station.arrivals++
    if (edge && edge.type === 'synchronous' && edge.timeoutMs !== undefined) {
      schedule({ kind: 'timeout', time: now + edge.timeoutMs, call })
    }
    if ((edge && clock.connectionDown(edge.id, now)) || clock.componentDown(station.component.id, now)) {
      settle(call, false)
      return
    }
    if (station.workers === null || station.busy < station.workers) {
      beginService(call)
      return
    }
    const limit = station.component.config.queueCapacity
    if (typeof limit === 'number' && station.queue.length >= limit) {
      if (measured(now)) station.dropped++
      settle(call, false)
      return
    }
    touch(station)
    station.queue.push(call)
    if (station.queue.length > station.maxQueue && measured(now)) station.maxQueue = station.queue.length
  }

  const finishService = (call: Call): void => {
    const station = call.station
    touch(station)
    station.busy--
    const next = station.queue.shift()
    if (next) beginService(next)

    if (call.settled) return // a sync dependency already failed it, or it timed out upstream
    call.pending = 1 // stays open until every dependency has been started
    for (const edge of station.outgoing) {
      const target = stations.get(edge.to)
      if (!target) continue
      const n = sampleCalls(rng, edge.callsPerRequest)
      for (let i = 0; i < n; i++) {
        if (edge.type === 'synchronous') {
          call.pending++
          tryDependency({ parent: call, edge, target, tries: 0 })
        } else startCall(target, null, edge)
        if (call.settled) return
      }
    }
    if (--call.pending === 0) settle(call, true)
  }

  // Seed the event list.
  const entryStation = stations.get(entry)
  if (entryStation && rate > 0) schedule({ kind: 'arrival', time: exponential(rng, 1000 / rate) })
  for (let b = 1; b <= bucketCount; b++) schedule({ kind: 'sample', time: Math.min(b * bucketMs, endMs) })

  let events = 0
  let capped = false
  for (;;) {
    const event = queue.pop()
    if (!event) break
    if (event.time > endMs) break
    if (events >= maxEvents) {
      capped = true
      break
    }
    events++
    now = event.time
    switch (event.kind) {
      case 'arrival': {
        offered += measured(now) ? 1 : 0
        startCall(entryStation!, null, null)
        schedule({ kind: 'arrival', time: now + exponential(rng, 1000 / rate) })
        break
      }
      case 'serviceDone':
        finishService(event.call)
        break
      case 'timeout':
        if (!event.call.reported && !event.call.settled) {
          if (measured(event.call.start)) {
            timedOutCalls++
            outcomes.get(event.call.dependency!.edge.id)!.timedOut++
          }
          report(event.call, false)
        }
        break
      case 'retry':
        tryDependency(event.dependency)
        break
      case 'sample':
        for (const [id, station] of stations) queueSamples[id]!.push(station.queue.length)
        break
    }
  }
  if (capped) {
    warnings.push({
      code: 'STOCHASTIC_EVENT_CAP',
      message: `Stopped after ${maxEvents.toLocaleString('en-US')} events at t=${(now / 1000).toFixed(1)}s; results cover the simulated part only.`,
      entityIds: [],
    })
  }
  now = Math.min(now, endMs)
  for (const station of stations.values()) touch(station)
  const simulatedMs = capped ? now : endMs
  const windowMs = Math.max(1, simulatedMs - warmupMs)

  // Per-component metrics (ComponentMetrics-compatible so the canvas overlay is shared).
  const components: StochasticComponentMetrics[] = doc.components.map((component) => {
    const station = stations.get(component.id)!
    const capacity = typeof component.config.capacityRps === 'number' && component.config.capacityRps > 0
      ? component.config.capacityRps
      : null
    const latency = latencyStats(station.responseTimes)
    const utilization = station.workers === null ? null : station.busyTimeMs / (station.workers * windowMs)
    const serviceTimeMs = typeof component.config.processingLatencyMs === 'number' ? component.config.processingLatencyMs : 0
    let status: ComponentStatus = 'ok'
    if (utilization !== null && (utilization >= 0.98 || station.dropped > 0)) status = 'overloaded'
    else if (utilization !== null && utilization >= warningUtilization) status = 'warning'
    return {
      componentId: component.id,
      name: component.name,
      type: component.type,
      arrivalRateRps: (station.arrivals * 1000) / windowMs,
      serviceRateRps: capacity,
      utilization,
      serviceTimeMs,
      waitTimeMs: latency ? Math.max(0, latency.meanMs - serviceTimeMs) : null,
      responseTimeMs: latency?.meanMs ?? null,
      status,
      workers: station.workers,
      completedRps: (station.completed * 1000) / windowMs,
      dropped: station.dropped,
      failed: station.failed,
      meanQueueDepth: station.queueArea / windowMs,
      maxQueueDepth: station.maxQueue,
      latency,
    }
  })

  const buckets: TimeBucket[] = []
  for (let b = 0; b < Math.ceil(simulatedMs / bucketMs); b++) {
    const ok = bucketOk[b]!
    const fail = bucketFail[b]!
    const sorted = [...bucketLatencies[b]!].sort((x, y) => x - y)
    buckets.push({
      t: b * bucketSeconds,
      throughputRps: ok / bucketSeconds,
      errorRate: ok + fail > 0 ? fail / (ok + fail) : 0,
      p50Ms: sorted.length ? percentile(sorted, 50) : null,
      p95Ms: sorted.length ? percentile(sorted, 95) : null,
      p99Ms: sorted.length ? percentile(sorted, 99) : null,
      retriesPerSecond: bucketRetries[b]! / bucketSeconds,
    })
  }

  const e2e = latencyStats(e2eLatencies)
  const droppedRequests = components.reduce((sum, c) => sum + c.dropped, 0)
  const bottleneckIds = components
    .filter((c) => c.status !== 'ok')
    .sort((a, b) => (b.utilization ?? 0) - (a.utilization ?? 0))
    .map((c) => c.componentId)

  return {
    mode: 'stochastic',
    scenarioId,
    seed,
    simulatedSeconds: simulatedMs / 1000,
    warmupSeconds: warmupMs / 1000,
    eventsProcessed: events,
    summary: {
      entryComponentId: entry,
      entryRateRps: rate,
      throughputRps: (completedRoots * 1000) / windowMs,
      endToEndLatencyMs: e2e?.meanMs ?? null,
      saturated: components.some((c) => c.status === 'overloaded'),
      bottleneckIds,
      offeredRequests: offered,
      completedRequests: completedRoots,
      failedRequests: failedRoots,
      errorRate: offered > 0 ? failedRoots / offered : 0,
      droppedRequests,
      timedOutCalls,
      retriedCalls,
      rejectedCalls,
      degradedRequests: degradedRoots,
      latency: e2e,
    },
    components,
    outcomes: [...outcomes.values()].map((o) => {
      const breaker = breakers.get(o.connectionId)
      return breaker ? { ...o, breakerOpen: breaker.openings.map((w) => ({ fromSeconds: w.startMs / 1000, toSeconds: Math.min(w.endMs ?? simulatedMs, simulatedMs) / 1000 })) } : o
    }),
    warnings,
    timeSeries: { bucketSeconds, buckets, queueDepth: queueSamples },
  }
}

/** Run a named AAL scenario stochastically (uses its workload, seed, duration). */
export function simulateScenarioStochastic(
  doc: AalDocument,
  scenario: AalScenario,
  options: StochasticOptions = {},
): StochasticResult | null {
  if (!scenario.workload) return null
  return simulateStochastic(
    doc,
    scenario.workload,
    { seed: scenario.seed, durationSeconds: scenario.durationSeconds, ...options },
    scenario.id,
  )
}
