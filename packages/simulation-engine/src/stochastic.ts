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
 *  - Request types: each request belongs to one type and follows only its connections.
 *  - The arrival rate may change over the run (traffic.ts), and components may add
 *    and remove copies with their load (autoscaling.ts).
 *  - Regions and zones: losing one takes its copies away, and calls that leave the
 *    zone or region take longer to arrive (placement.ts). Work that had started
 *    in a lost copy still finishes.
 *  - Metrics exclude a warm-up period; time series cover the whole run.
 */
import { placements, placesOf, type AalComponent, type AalDocument, type AalPlace, type AalScenario, type AalWorkload, type TrafficPattern } from '@artimus/aal-spec'
import { autoscalingOf, SCALE_CHECK_SECONDS, SCALE_DOWN_WAIT_SECONDS, wantedCopies, type Autoscaling } from './autoscaling'
import { CircuitBreaker } from './breaker'
import { EventQueue, type TimedEvent } from './event-queue'
import { Fifo } from './fifo'
import type { Fault } from './faults'
import { buildGraph, type SimEdge } from './graph'
import { copiesLeft, copiesOf, isPlaceFault, lostPlaces, networkDelays } from './placement'
import { movedTo, standbyOf, type Standby } from './standby'
import { createRng, type Rng } from './rng'
import { buildRoutes, cycleWarnings, routeLoad, type Route } from './routes'
import { trafficOf } from './traffic'
import type {
  ComponentMetrics,
  ComponentStatus,
  RequestTypeMetrics,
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
  /** Busiest 5 seconds, 0–1. Only when traffic or copies change during the run. */
  peakUtilization?: number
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
  /** Requests that arrived, per second. */
  offeredRps: number
  /** Of the requests that arrived in this bucket, those answered in the end; per second. */
  throughputRps: number
  /** Answers given in this bucket, whenever the request arrived; per second. */
  answeredRps: number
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
  /** Absent when the traffic was steady. */
  traffic?: TrafficPattern
  timeSeries: {
    bucketSeconds: number
    buckets: TimeBucket[]
    /** Queue depth sampled at the end of each bucket, per component. */
    queueDepth: Record<string, number[]>
    /** Running copies at the end of each bucket, for components with autoscaling. */
    copies?: Record<string, number[]>
  }
}

const DEFAULT_DURATION_SECONDS = 60
const DEFAULT_WARMUP_FRACTION = 0.1
const DEFAULT_MAX_EVENTS = 3_000_000
const DEFAULT_WARNING_UTILIZATION = 0.8
const MIN_DURATION_SECONDS = 5
/** Measured ≈1.35 events per call on the bundled templates; 1.5 leaves headroom. */
const EVENTS_PER_CALL = 1.5
/** With delays between places, arriving is an event of its own. */
const EVENTS_PER_DELAYED_CALL = 2.5

/* ----------------------------------------------------------------- stations */

interface Station {
  component: AalComponent
  /** null ⇒ uncapped (infinite servers). */
  workers: number | null
  meanServiceMs: number
  busy: number
  queue: Fifo<Call>
  scaler: Scaler | null
  places: AalPlace[]
  /** No copy is running, because its zones or regions are lost. */
  lost: boolean
  /** Its copy in another region, used while no copy is left at home. */
  standby: Standby | null
  /** When the last copy at home was lost; null while there is one. */
  goneSince: number | null
  onStandby: boolean
  // stats (measured window only, except the queue samples)
  arrivals: number
  completed: number
  dropped: number
  failed: number
  busyTimeMs: number
  /** Only kept when places can be lost: workers × time in the measured window. */
  workerTimeMs: number
  queueArea: number
  maxQueue: number
  lastChange: number
  responseTimes: number[]
}

/** State of one autoscaled component. */
interface Scaler {
  rule: Autoscaling
  copies: number
  starting: number
  /** Whole run, not only the measured window. */
  busyMs: number
  workerMs: number
  /** Totals at the last check. */
  seenBusyMs: number
  seenWorkerMs: number
  wanted: { t: number; copies: number }[]
  // measured window
  measuredWorkerMs: number
  measuredCopyMs: number
  min: number
  max: number
}

interface Call {
  route: Route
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
  | (TimedEvent & { kind: 'arrive'; call: Call; edge: SimEdge })
  | (TimedEvent & { kind: 'places' })
  | (TimedEvent & { kind: 'retry'; dependency: Dependency })
  | (TimedEvent & { kind: 'sample' })
  | (TimedEvent & { kind: 'scaleCheck' })
  | (TimedEvent & { kind: 'copiesReady'; station: Station; count: number })

function workersFor(component: AalComponent): { workers: number | null; meanServiceMs: number } {
  const cap = component.config.capacityRps
  const s = component.config.processingLatencyMs
  const serviceMs = typeof s === 'number' && s >= 0 ? s : 0
  if (typeof cap !== 'number' || cap <= 0) return { workers: null, meanServiceMs: serviceMs }
  const workers = Math.max(1, Math.round((cap * serviceMs) / 1000))
  return { workers, meanServiceMs: (workers * 1000) / cap }
}

function scalerFor(component: AalComponent): Scaler | null {
  const rule = autoscalingOf(component)
  if (!rule) return null
  const copies = rule.initial
  return { rule, copies, starting: 0, busyMs: 0, workerMs: 0, seenBusyMs: 0, seenWorkerMs: 0, wanted: [], measuredWorkerMs: 0, measuredCopyMs: 0, min: copies, max: copies }
}

const withCapacity = (component: AalComponent, capacityRps: number): AalComponent => ({ ...component, config: { ...component.config, capacityRps } })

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

  /** Every fault running at time t. */
  at(t: number): Fault[] {
    return [...this.byTarget.keys()].flatMap((id) => this.active(id, t))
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

  const where = placements(doc)
  const places = placesOf(doc)
  const placeFaults = faults.filter(isPlaceFault)
  const stations = new Map<string, Station>()
  for (const component of doc.components) {
    const scaler = scalerFor(component)
    stations.set(component.id, {
      component,
      ...workersFor(scaler ? withCapacity(component, scaler.rule.perCopyRps * scaler.copies) : component),
      scaler,
      places: where.get(component.id) ?? [],
      lost: false,
      standby: standbyOf(component, where.get(component.id) ?? [], places),
      goneSince: null,
      onStandby: false,
      busy: 0,
      queue: new Fifo(),
      arrivals: 0,
      completed: 0,
      dropped: 0,
      failed: 0,
      busyTimeMs: 0,
      workerTimeMs: 0,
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

  const { routes, warnings: routeWarnings } = buildRoutes(doc, graph, entry)
  warnings.push(...cycleWarnings(routes, 'Architecture contains a cycle; back-edges were ignored.'), ...routeWarnings)
  const traffic = trafficOf(workload.traffic)
  const scaled = [...stations.values()].filter((s) => s.scaler)
  /** Components whose copies can be lost with a zone or region. */
  const exposed = placeFaults.length > 0 ? [...stations.values()].filter((s) => s.places.length > 0) : []
  let delays = networkDelays(doc)
  const eventsPerCall = delays.size > 0 ? EVENTS_PER_DELAYED_CALL : EVENTS_PER_CALL
  /** Averages over the run hide the busy part. */
  const changing = !traffic.steady || scaled.length > 0 || exposed.length > 0

  // Event budget: shorten the run (never below MIN_DURATION_SECONDS) when needed.
  let callsPerSecond = 0
  if (stations.has(entry)) {
    for (const route of routes) for (const calls of routeLoad(route, entry, rate * traffic.average).byComponent.values()) callsPerSecond += calls
  }
  const requestedSeconds = options.durationSeconds ?? DEFAULT_DURATION_SECONDS
  const affordableSeconds = callsPerSecond > 0 ? maxEvents / (callsPerSecond * eventsPerCall) : Infinity
  const plannedSeconds = Math.max(MIN_DURATION_SECONDS, Math.min(requestedSeconds, Math.floor(affordableSeconds)))
  if (plannedSeconds < requestedSeconds) {
    warnings.push({
      code: 'STOCHASTIC_SHORTENED',
      message: `Simulated ${plannedSeconds}s instead of ${requestedSeconds}s to stay within the event budget (${(callsPerSecond * eventsPerCall).toFixed(0)} events/s).`,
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
  for (const id of stations.keys()) {
    for (const edge of graph.outgoing.get(id) ?? []) {
      if (edge.type !== 'synchronous' || !routes.some((r) => r.outgoing.get(id)?.some((e) => e.id === edge.id))) continue
      outcomes.set(edge.id, { connectionId: edge.id, calls: 0, failed: 0, timedOut: 0, retries: 0, rejected: 0 })
      if (edge.breaker) breakers.set(edge.id, new CircuitBreaker(edge.breaker))
    }
  }

  const bucketAnswered = new Array<number>(bucketCount).fill(0)
  const bucketOffered = new Array<number>(bucketCount).fill(0)
  const byRoute = new Map(routes.map((route) => [route, { offered: 0, failed: 0, latencies: [] as number[] }]))
  const copySamples: Record<string, number[]> = {}
  for (const station of scaled) copySamples[station.component.id] = []
  /** Busy share of each bucket, per component; only filled when `changing`. */
  const busySamples = new Map<string, number[]>([...stations.keys()].map((id) => [id, []]))
  const bucketBusy = new Map<Station, { busyMs: number; workerMs: number }>([...stations.values()].map((s) => [s, { busyMs: 0, workerMs: 0 }]))

  const measured = (t: number) => t >= warmupMs

  /** Advance time-weighted stats for a station before its busy/queue state changes. */
  const touch = (station: Station): void => {
    const from = Math.max(station.lastChange, warmupMs)
    const to = Math.min(now, endMs)
    if (to > from) {
      const busy = station.workers === null ? 0 : station.busy
      station.busyTimeMs += busy * (to - from)
      if (!station.lost) station.workerTimeMs += (station.workers ?? 0) * (to - from)
      station.queueArea += station.queue.length * (to - from)
      if (station.scaler) {
        station.scaler.measuredWorkerMs += (station.workers ?? 0) * (to - from)
        station.scaler.measuredCopyMs += station.scaler.copies * (to - from)
      }
    }
    if (changing && station.workers !== null) {
      const elapsed = Math.max(0, Math.min(now, endMs) - station.lastChange)
      const sample = bucketBusy.get(station)!
      sample.busyMs += station.busy * elapsed
      sample.workerMs += station.workers * elapsed
      if (station.scaler) {
        station.scaler.busyMs += station.busy * elapsed
        station.scaler.workerMs += station.workers * elapsed
      }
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
        bucketAnswered[Math.min(bucketCount - 1, Math.floor(now / bucketMs))]!++
        bucketLatencies[bucket]!.push(now - call.start)
      } else bucketFail[bucket]!++
      if (measured(call.start)) {
        if (ok) {
          completedRoots++
          if (call.degraded) degradedRoots++
          e2eLatencies.push(now - call.start)
          byRoute.get(call.route)!.latencies.push(now - call.start)
        } else {
          failedRoots++
          byRoute.get(call.route)!.failed++
        }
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
    startCall(target, dependency.parent.route, dependency, edge, permission === 'trial')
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

  const startCall = (station: Station, route: Route, dependency: Dependency | null, edge: SimEdge | null, trial = false): void => {
    const call: Call = { station, route, dependency, pending: 0, start: now, settled: false, reported: false, root: edge === null, degraded: false, trial }
    if (edge && edge.type === 'synchronous' && edge.timeoutMs !== undefined) {
      schedule({ kind: 'timeout', time: now + edge.timeoutMs, call })
    }
    const delay = edge ? networkDelay(edge.id) : 0
    if (edge && delay > 0) schedule({ kind: 'arrive', time: now + delay, call, edge })
    else arrive(call, edge)
  }

  /** The extra time of this call when it leaves its zone or region. */
  const networkDelay = (connectionId: string): number => {
    const delay = delays.get(connectionId)
    if (!delay) return 0
    const chance = rng()
    return chance < delay.regionChance ? delay.regionMs : chance < delay.regionChance + delay.zoneChance ? delay.zoneMs : 0
  }

  const arrive = (call: Call, edge: SimEdge | null): void => {
    const { station } = call
    call.start = now
    if (measured(now)) station.arrivals++
    if ((edge && clock.connectionDown(edge.id, now)) || station.lost || clock.componentDown(station.component.id, now)) {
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
    // After copies were removed, the work that was already running finishes first.
    const next = station.workers === null || station.busy < station.workers ? station.queue.shift() : undefined
    if (next) beginService(next)

    if (call.settled) return // a sync dependency already failed it, or it timed out upstream
    call.pending = 1 // stays open until every dependency has been started
    for (const edge of call.route.outgoing.get(station.component.id) ?? []) {
      const target = stations.get(edge.to)
      if (!target) continue
      const n = sampleCalls(rng, edge.callsPerRequest)
      for (let i = 0; i < n; i++) {
        if (edge.type === 'synchronous') {
          call.pending++
          tryDependency({ parent: call, edge, target, tries: 0 })
        } else startCall(target, call.route, null, edge)
        if (call.settled) return
      }
    }
    if (--call.pending === 0) settle(call, true)
  }

  const resize = (station: Station, capacityRps: number): void => {
    Object.assign(station, workersFor(withCapacity(station.component, capacityRps)))
    while (station.busy < station.workers!) {
      const next = station.queue.shift()
      if (!next) break
      beginService(next)
    }
  }

  /** Take away the copies in places that are lost now, and bring back the ones that returned. */
  let lost: ReadonlySet<string> = new Set()
  const updatePlaces = (): void => {
    const before = lost
    lost = lostPlaces(doc, clock.at(now))
    delays = networkDelays(doc, lost)
    for (const station of exposed) {
      const { places, scaler, component } = station
      const alive = places.filter((p) => !lost.has(p.id))
      if (switchToStandby(station, scaler ? alive.length === 0 : copiesLeft(copiesOf(component), places, lost) === 0)) continue
      if (scaler) {
        const wasAlive = places.filter((p) => !before.has(p.id))
        if (alive.length === 0) {
          touch(station)
          station.lost = true
        } else if (alive.length < places.length || station.lost) setCopies(station, copiesLeft(scaler.copies, wasAlive.length > 0 ? wasAlive : places, lost))
        continue
      }
      touch(station)
      const copies = copiesOf(component)
      const left = copiesLeft(copies, places, lost)
      station.lost = left === 0
      if (left > 0 && station.workers !== null) resize(station, (component.config.capacityRps! * left) / copies)
    }
    const moves = exposed.filter((s) => s.onStandby)
    if (moves.length > 0) delays = networkDelays(movedTo(doc, new Map(moves.map((s) => [s.component.id, s.standby!.region.id]))), lost)
  }

  /** True while the standby copy does the work. It starts when the last copy at home is lost, and is ready after `switchSeconds`. */
  const switchToStandby = (station: Station, gone: boolean): boolean => {
    const { standby, scaler, component } = station
    const wasOnStandby = station.onStandby
    station.onStandby = false
    if (!standby || !gone || lost.has(standby.region.id)) {
      station.goneSince = null
      return false
    }
    if (station.goneSince === null) {
      station.goneSince = now
      if (standby.switchSeconds > 0) schedule({ kind: 'places', time: now + standby.switchSeconds * 1000 })
    }
    if (now < station.goneSince + standby.switchSeconds * 1000) return false
    station.onStandby = true
    if (wasOnStandby) return true
    touch(station)
    station.lost = false
    if (scaler) resize(station, scaler.rule.perCopyRps * scaler.copies)
    else if (station.workers !== null) resize(station, component.config.capacityRps!)
    return true
  }

  const setCopies = (station: Station, copies: number): void => {
    const scaler = station.scaler!
    touch(station)
    scaler.copies = copies
    if (measured(now)) {
      scaler.min = Math.min(scaler.min, copies)
      scaler.max = Math.max(scaler.max, copies)
    }
    station.lost = copies === 0 || (!station.onStandby && station.places.length > 0 && station.places.every((p) => lost.has(p.id)))
    if (!station.lost) resize(station, scaler.rule.perCopyRps * copies)
  }

  const checkScale = (station: Station): void => {
    const scaler = station.scaler!
    touch(station)
    const workerMs = scaler.workerMs - scaler.seenWorkerMs
    const utilization = workerMs > 0 ? Math.min(1, (scaler.busyMs - scaler.seenBusyMs) / workerMs) : 0
    scaler.seenBusyMs = scaler.busyMs
    scaler.seenWorkerMs = scaler.workerMs
    if (clock.componentDown(station.component.id, now)) return // no load to judge by
    if (station.lost && scaler.copies > 0) return // nowhere to start a copy
    const wanted = scaler.copies === 0 ? Math.max(1, scaler.rule.min) : wantedCopies(scaler.rule, scaler.copies, utilization)
    scaler.wanted = [...scaler.wanted.filter((w) => w.t > now - SCALE_DOWN_WAIT_SECONDS * 1000), { t: now, copies: wanted }]
    const missing = wanted - scaler.copies - scaler.starting
    if (missing > 0) {
      scaler.starting += missing
      schedule({ kind: 'copiesReady', time: now + scaler.rule.startupSeconds * 1000, station, count: missing })
    } else if (wanted < scaler.copies && scaler.starting === 0 && now >= SCALE_DOWN_WAIT_SECONDS * 1000) {
      const needed = Math.max(...scaler.wanted.map((w) => w.copies))
      if (needed < scaler.copies) setCopies(station, needed)
    }
  }

  /** Time of the next arrival; with changing traffic, candidates at the peak rate are thinned out. */
  const nextArrival = (): number => {
    let time = now + exponential(rng, 1000 / (rate * traffic.peak))
    while (!traffic.steady && time < endMs && rng() * traffic.peak >= traffic.at(time / endMs)) time += exponential(rng, 1000 / (rate * traffic.peak))
    return time
  }
  const pickRoute = (): Route => {
    if (routes.length === 1) return routes[0]!
    let left = rng()
    return routes.find((r) => (left -= r.share) < 0) ?? routes[routes.length - 1]!
  }

  // Seed the event list.
  const entryStation = stations.get(entry)
  if (entryStation && rate > 0) schedule({ kind: 'arrival', time: nextArrival() })
  if (exposed.length > 0) {
    updatePlaces()
    const times = placeFaults.map(windowOf).flatMap((w) => [w.startMs, w.endMs]).filter((t) => t > 0 && t < endMs)
    for (const time of new Set(times)) schedule({ kind: 'places', time })
  }
  if (scaled.length > 0) schedule({ kind: 'scaleCheck', time: SCALE_CHECK_SECONDS * 1000 })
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
        const route = pickRoute()
        bucketOffered[Math.min(bucketCount - 1, Math.floor(now / bucketMs))]!++
        if (measured(now)) {
          offered++
          byRoute.get(route)!.offered++
        }
        startCall(entryStation!, route, null, null)
        schedule({ kind: 'arrival', time: nextArrival() })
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
      case 'arrive':
        arrive(event.call, event.edge)
        break
      case 'places':
        updatePlaces()
        break
      case 'retry':
        tryDependency(event.dependency)
        break
      case 'sample':
        for (const [id, station] of stations) queueSamples[id]!.push(station.queue.length)
        for (const station of scaled) copySamples[station.component.id]!.push(station.lost ? 0 : station.scaler!.copies)
        if (changing) {
          for (const [station, sample] of bucketBusy) {
            touch(station)
            busySamples.get(station.component.id)!.push(sample.workerMs > 0 ? sample.busyMs / sample.workerMs : 0)
            sample.busyMs = sample.workerMs = 0
          }
        }
        break
      case 'scaleCheck':
        for (const station of scaled) checkScale(station)
        schedule({ kind: 'scaleCheck', time: now + SCALE_CHECK_SECONDS * 1000 })
        break
      case 'copiesReady':
        event.station.scaler!.starting -= event.count
        setCopies(event.station, event.station.scaler!.copies + event.count)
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

  const smoothing = Math.max(1, Math.round(5 / bucketSeconds))
  const busiest = (samples: number[]): number => {
    const from = Math.floor(warmupMs / bucketMs)
    let peak = 0
    for (let i = from; i < samples.length; i++) {
      const window = samples.slice(Math.max(from, i - smoothing + 1), i + 1)
      if (window.length === smoothing) peak = Math.max(peak, window.reduce((sum, v) => sum + v, 0) / smoothing)
    }
    return Math.min(1, peak)
  }

  // Per-component metrics (ComponentMetrics-compatible so the canvas overlay is shared).
  const canLose = new Set(exposed)
  const components: StochasticComponentMetrics[] = doc.components.map((component) => {
    const station = stations.get(component.id)!
    const { scaler } = station
    const averageCopies = scaler ? scaler.measuredCopyMs / windowMs : 0
    const capacity = scaler
      ? scaler.rule.perCopyRps * averageCopies
      : typeof component.config.capacityRps === 'number' && component.config.capacityRps > 0
        ? component.config.capacityRps * (canLose.has(station) ? station.workerTimeMs / (workersFor(component).workers! * windowMs) : 1)
        : null
    const latency = latencyStats(station.responseTimes)
    const utilization = station.workers === null ? null : station.busyTimeMs / (scaler ? Math.max(1, scaler.measuredWorkerMs) : canLose.has(station) ? Math.max(1, station.workerTimeMs) : station.workers * windowMs)
    const peakUtilization = changing && utilization !== null ? Math.max(utilization, busiest(busySamples.get(component.id)!)) : undefined
    const judged = peakUtilization ?? utilization
    const serviceTimeMs = typeof component.config.processingLatencyMs === 'number' ? component.config.processingLatencyMs : 0
    let status: ComponentStatus = 'ok'
    if (judged !== null && (judged >= 0.98 || station.dropped > 0)) status = 'overloaded'
    else if (judged !== null && judged >= warningUtilization) status = 'warning'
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
      ...(peakUtilization !== undefined ? { peakUtilization } : {}),
      ...(scaler ? { copies: { min: scaler.min, max: scaler.max, average: averageCopies } } : {}),
    }
  })

  const buckets: TimeBucket[] = []
  for (let b = 0; b < Math.ceil(simulatedMs / bucketMs); b++) {
    const ok = bucketOk[b]!
    const fail = bucketFail[b]!
    const sorted = [...bucketLatencies[b]!].sort((x, y) => x - y)
    buckets.push({
      t: b * bucketSeconds,
      offeredRps: bucketOffered[b]! / bucketSeconds,
      throughputRps: ok / bucketSeconds,
      answeredRps: bucketAnswered[b]! / bucketSeconds,
      errorRate: ok + fail > 0 ? fail / (ok + fail) : 0,
      p50Ms: sorted.length ? percentile(sorted, 50) : null,
      p95Ms: sorted.length ? percentile(sorted, 95) : null,
      p99Ms: sorted.length ? percentile(sorted, 99) : null,
      retriesPerSecond: bucketRetries[b]! / bucketSeconds,
    })
  }

  const requestTypes = routes.flatMap((route): RequestTypeMetrics[] => {
    if (!route.type) return []
    const seen = byRoute.get(route)!
    const latency = latencyStats(seen.latencies)
    return [
      {
        typeId: route.type.id,
        name: route.type.name,
        share: route.share,
        entryRateRps: (seen.offered * 1000) / windowMs,
        throughputRps: (seen.latencies.length * 1000) / windowMs,
        endToEndLatencyMs: latency?.meanMs ?? null,
        p95Ms: latency?.p95Ms ?? null,
        errorRate: seen.offered > 0 ? seen.failed / seen.offered : 0,
      },
    ]
  })

  const e2e = latencyStats(e2eLatencies)
  const droppedRequests = components.reduce((sum, c) => sum + c.dropped, 0)
  const bottleneckIds = components
    .filter((c) => c.status !== 'ok')
    .sort((a, b) => (b.peakUtilization ?? b.utilization ?? 0) - (a.peakUtilization ?? a.utilization ?? 0))
    .map((c) => c.componentId)

  return {
    mode: 'stochastic',
    scenarioId,
    seed,
    simulatedSeconds: simulatedMs / 1000,
    warmupSeconds: warmupMs / 1000,
    eventsProcessed: events,
    ...(!traffic.steady && workload.traffic ? { traffic: workload.traffic } : {}),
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
    timeSeries: { bucketSeconds, buckets, queueDepth: queueSamples, ...(scaled.length > 0 ? { copies: copySamples } : {}) },
    ...(requestTypes.length > 0 ? { requestTypes } : {}),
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
