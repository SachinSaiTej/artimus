/**
 * Challenge grading: does a design meet a brief's targets?
 *
 * Fair comparison rules (documented in SIMULATION_MODEL.md):
 *  - Latency, availability, and prices are the catalogue's; values entered in the
 *    document are ignored. Capacity, replicas, connections, and retries count.
 *  - Every request uses the whole design (request types are left out), and the copies
 *    are the ones entered (autoscaling is left out). Regions and zones are left out.
 *  - A cache or CDN may absorb at most 90% of requests.
 *  - Required parts must be reached by a minimum share of requests, so a design
 *    cannot pass by leaving the work out or by hiding it behind an optional call.
 *  - Three fixed seeds; the worst result counts, so a design always gets the same grade.
 */
import { getComponentTypeDef, type AalComponent, type AalConnection, type AalDocument, type AalWorkload } from '@artimus/aal-spec'
import { computeAvailability } from './availability'
import { estimateCost } from './cost'
import { simulateWorkload } from './simulate'
import type { StochasticComponentMetrics, StochasticOptions, StochasticResult } from './stochastic'

export interface ChallengeRequirement {
  /** What the part is for, e.g. "a database that stores the links". */
  label: string
  /** Any of these component types counts. */
  types: string[]
  /** Requests reaching these types ÷ requests entering the system. */
  minShare: number
  /** The user's answer depends on it: only non-optional synchronous calls count. */
  waits?: boolean
}

export interface ChallengeTargets {
  p99Ms: number
  /** 0–1 */
  errorRate: number
  /** 0–1 */
  availability: number
  monthlyUsd: number
}

export interface Challenge {
  id: string
  title: string
  brief: string
  requestsPerSecond: number
  targets: ChallengeTargets
  requirements: ChallengeRequirement[]
}

export interface ChallengeCheck {
  id: string
  label: string
  passed: boolean
  /** What the design achieved, ready to show. */
  actual: string
  /** Why it failed and where to look. Only on failed checks. */
  reason?: string
  /** Components or connections to look at. */
  entityIds: string[]
}

export interface ChallengeGrade {
  passed: boolean
  checks: ChallengeCheck[]
}

export const CHALLENGE_SEEDS = [11, 23, 47] as const
export const MAX_HIT_RATE = 0.9
const RUN_SECONDS = 20
const MAX_EVENTS_PER_RUN = 1_500_000
const DATA_STORES = new Set(['relational_database', 'nosql_database', 'object_storage', 'search_index'])

const whole = (n: number) => Math.round(n).toLocaleString('en-US')
const percent = (share: number, digits = 1) => `${Number((share * 100).toFixed(digits))}%`
const usd = (n: number) => `$${whole(n)}`

export function challengeEntry(doc: AalDocument): AalComponent | undefined {
  return doc.components.find((c) => c.type === 'client')
}

/** The document as it is graded: catalogue latency and availability, no entered prices, request types, autoscaling, regions, zones, or standby copies. */
export function applyChallengeRules(doc: AalDocument): AalDocument {
  const { requestTypes: _requestTypes, network: _network, ...rest } = doc
  return {
    ...rest,
    groups: doc.groups.filter((g) => !g.kind),
    components: doc.components.map((c) => {
      const { availability: _availability, monthlyCostUsd: _price, autoscaling: _autoscaling, standby: _standby, ...config } = c.config
      return { ...c, config: { ...getComponentTypeDef(c.type)?.defaultConfig, ...config, ...lockedLatency(c.type) } }
    }),
  }
}

function lockedLatency(type: string): { processingLatencyMs?: number } {
  const latency = getComponentTypeDef(type)?.defaultConfig.processingLatencyMs
  return latency === undefined ? {} : { processingLatencyMs: latency }
}

const sendsTraffic = (doc: AalDocument, entry: AalComponent) => doc.connections.some((c) => c.from === entry.id)

function workloadOf(entry: AalComponent, challenge: Challenge): AalWorkload {
  return { entryComponentId: entry.id, arrivalRatePerSec: challenge.requestsPerSecond }
}

/** The three runs to simulate; empty when no traffic can enter the design. */
export function challengeRuns(doc: AalDocument, challenge: Challenge): { doc: AalDocument; workload: AalWorkload; options: StochasticOptions }[] {
  const entry = challengeEntry(doc)
  if (!entry || !sendsTraffic(doc, entry)) return []
  const graded = applyChallengeRules(doc)
  return CHALLENGE_SEEDS.map((seed) => ({
    doc: graded,
    workload: workloadOf(entry, challenge),
    options: { seed, durationSeconds: RUN_SECONDS, maxEvents: MAX_EVENTS_PER_RUN },
  }))
}

/** Connections that skip more work than a 90% hit rate allows. */
function tooManyHits(doc: AalDocument): AalConnection[] {
  const typeOf = new Map(doc.components.map((c) => [c.id, c.type]))
  const callsOf = (c: AalConnection) => (typeof c.config.callsPerRequest === 'number' ? c.config.callsPerRequest : 1)
  const callsCache = new Set(doc.connections.filter((c) => typeOf.get(c.to) === 'cache').map((c) => c.from))
  const floor = 1 - MAX_HIT_RATE - 1e-9
  return doc.components.flatMap((component) => {
    const out = doc.connections.filter((c) => c.from === component.id)
    if (component.type === 'cdn' || component.type === 'cache') {
      return out.length > 0 && out.reduce((sum, c) => sum + callsOf(c), 0) < floor ? out : []
    }
    if (!callsCache.has(component.id)) return []
    return out.filter((c) => DATA_STORES.has(typeOf.get(c.to) ?? '') && callsOf(c) < floor)
  })
}

function ruleChecks(doc: AalDocument, challenge: Challenge, entry: AalComponent): ChallengeCheck[] {
  const nameOf = new Map(doc.components.map((c) => [c.id, c.name]))
  const loadIn = (d: AalDocument) =>
    new Map(simulateWorkload(d, workloadOf(entry, challenge)).components.map((m) => [m.componentId, m.arrivalRateRps - (m.retryRateRps ?? 0)]))
  const anyLoad = loadIn(doc)
  const waitedLoad = loadIn({ ...doc, connections: doc.connections.filter((c) => c.type === 'synchronous' && !c.config.optional) })

  const checks = challenge.requirements.map((need, index): ChallengeCheck => {
    const parts = doc.components.filter((c) => need.types.includes(c.type))
    const load = need.waits ? waitedLoad : anyLoad
    const share = parts.reduce((sum, c) => sum + (load.get(c.id) ?? 0), 0) / challenge.requestsPerSecond
    const passed = share >= need.minShare - 1e-9
    return {
      id: `requirement-${index}`,
      label: `Has ${need.label}`,
      passed,
      actual: parts.length === 0 ? 'missing' : `reached by ${percent(share)} of requests`,
      entityIds: parts.map((c) => c.id),
      ...(passed
        ? {}
        : {
            reason:
              parts.length === 0
                ? `Add one: ${need.types.map((t) => getComponentTypeDef(t)?.label ?? t).join(' or ')}.`
                : `At least ${percent(need.minShare)} of requests must reach it${need.waits ? ' over synchronous connections that are not optional' : ''}.`,
          }),
    }
  })

  const skipping = tooManyHits(doc)
  if (skipping.length > 0) {
    checks.push({
      id: 'hit-rate',
      label: `Hit rate of at most ${percent(MAX_HIT_RATE)}`,
      passed: false,
      actual: 'too high',
      reason: `Set Calls per request to 0.1 or more on ${skipping.map((c) => `${nameOf.get(c.from)} → ${nameOf.get(c.to)}`).join(', ')}.`,
      entityIds: skipping.map((c) => c.id),
    })
  }
  const unknown = doc.components.filter((c) => !getComponentTypeDef(c.type))
  if (unknown.length > 0) {
    checks.push({
      id: 'known-types',
      label: 'Built from palette components only',
      passed: false,
      actual: unknown.map((c) => c.name).join(', '),
      reason: 'These have no built-in latency or price, so they cannot be graded.',
      entityIds: unknown.map((c) => c.id),
    })
  }
  return checks
}

function loadCheck(doc: AalDocument, challenge: Challenge, entry: AalComponent): ChallengeCheck {
  const over = simulateWorkload(doc, workloadOf(entry, challenge)).components.filter((m) => m.status === 'overloaded')
  return {
    id: 'load',
    label: `Handles ${whole(challenge.requestsPerSecond)} requests/s`,
    passed: over.length === 0,
    actual: over.length === 0 ? 'keeps up' : `${over.length} overloaded`,
    entityIds: over.map((m) => m.componentId),
    ...(over.length > 0
      ? { reason: `${over.map((m) => `${m.name} gets ${whole(m.arrivalRateRps)} requests/s but handles ${whole(m.serviceRateRps ?? 0)}`).join('; ')}.` }
      : {}),
  }
}

/** Average time a request queues at a component before work on it starts (Little's law). */
const queueMs = (c: StochasticComponentMetrics) => (c.arrivalRateRps > 0 ? (c.meanQueueDepth / c.arrivalRateRps) * 1000 : 0)

function measuredChecks(doc: AalDocument, challenge: Challenge, entry: AalComponent, runs: StochasticResult[]): ChallengeCheck[] {
  const { p99Ms, errorRate } = challenge.targets
  // A run where nothing succeeded has no latency: worse than any number.
  const p99Of = (r: StochasticResult) => r.summary.latency?.p99Ms ?? Infinity
  const slowest = runs.reduce((a, b) => (p99Of(b) > p99Of(a) ? b : a))
  const failing = runs.reduce((a, b) => (b.summary.errorRate > a.summary.errorRate ? b : a))
  const p99 = p99Of(slowest)
  const errors = failing.summary.errorRate
  const onPath = new Set(computeAvailability(doc, entry.id)?.criticalIds)
  const waiting = slowest.components.filter((c) => onPath.has(c.componentId)).sort((a, b) => queueMs(b) - queueMs(a))[0]
  const longWait = waiting !== undefined && queueMs(waiting) > p99Ms / 20
  const worstConnection = [...failing.components].sort((a, b) => b.failed - a.failed).find((c) => c.type !== 'client' && c.failed > 0)
  return [
    {
      id: 'p99',
      label: `p99 latency under ${whole(p99Ms)} ms`,
      passed: p99 < p99Ms,
      actual: Number.isFinite(p99) ? `${whole(p99)} ms` : 'no request succeeded',
      entityIds: p99 < p99Ms || !longWait ? [] : [waiting.componentId],
      ...(p99 < p99Ms
        ? {}
        : {
            reason: longWait
              ? `Requests wait longest at ${waiting.name}. Give it more capacity or send it fewer calls.`
              : 'Little of it is waiting: the steps a request goes through take this long. Remove steps, or answer more requests from a cache.',
          }),
    },
    {
      id: 'errors',
      label: `At most ${percent(errorRate, 2)} errors`,
      passed: errors <= errorRate,
      actual: percent(errors, 2),
      entityIds: errors <= errorRate || !worstConnection ? [] : [worstConnection.componentId],
      ...(errors <= errorRate
        ? {}
        : { reason: worstConnection ? `Most failures are at ${worstConnection.name}: check its queue, timeouts, and capacity.` : 'Check timeouts and queue limits.' }),
    },
  ]
}

function staticChecks(doc: AalDocument, challenge: Challenge, entry: AalComponent): ChallengeCheck[] {
  const { availability: wanted, monthlyUsd } = challenge.targets
  const report = computeAvailability(doc, entry.id)
  const available = report?.systemAvailability ?? 0
  const nameOf = new Map(doc.components.map((c) => [c.id, c.name]))
  const weak = report?.spofIds.length ? report.spofIds : report?.weakestId ? [report.weakestId] : []
  const cost = estimateCost(doc, workloadOf(entry, challenge))
  const biggest = cost.components.slice(0, 2)
  return [
    {
      id: 'availability',
      label: `At least ${percent(wanted, 4)} available`,
      passed: available >= wanted,
      actual: percent(Math.floor(available * 1e6) / 1e6, 4),
      entityIds: available >= wanted ? [] : weak,
      ...(available >= wanted
        ? {}
        : { reason: `${report?.spofIds.length ? 'Only one copy of' : 'Weakest part:'} ${weak.map((id) => nameOf.get(id)).join(', ')}. Add replicas.` }),
    },
    {
      id: 'cost',
      label: `Under ${usd(monthlyUsd)} a month`,
      passed: cost.monthlyUsd < monthlyUsd,
      actual: usd(cost.monthlyUsd),
      entityIds: cost.monthlyUsd < monthlyUsd ? [] : biggest.map((c) => c.componentId),
      ...(cost.monthlyUsd < monthlyUsd ? {} : { reason: `Most expensive: ${biggest.map((c) => `${c.name} ${usd(c.monthlyUsd ?? 0)}`).join(', ')}.` }),
    },
  ]
}

/** Grade a design from its finished runs (see `challengeRuns`). Pass the document as it was when they started. */
export function gradeChallenge(doc: AalDocument, challenge: Challenge, runs: StochasticResult[]): ChallengeGrade {
  const entry = challengeEntry(doc)
  if (!entry || runs.length === 0) {
    // Without traffic every measurement would look perfect.
    const missing = {
      id: 'client',
      label: 'The Client sends requests to your system',
      passed: false,
      actual: entry ? 'not connected' : 'no Client',
      reason: entry ? 'Connect the Client to the first part of your design.' : 'Traffic starts at the Client. Add one and connect it.',
      entityIds: entry ? [entry.id] : [],
    }
    return { passed: false, checks: [missing] }
  }
  const graded = applyChallengeRules(doc)
  const checks = [
    ...ruleChecks(graded, challenge, entry),
    loadCheck(graded, challenge, entry),
    ...measuredChecks(graded, challenge, entry, runs),
    ...staticChecks(graded, challenge, entry),
  ]
  return { passed: checks.every((c) => c.passed), checks }
}
