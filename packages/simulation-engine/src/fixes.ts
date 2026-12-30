/**
 * "How do I fix this?" Fixed rules propose changes to a design; the caller runs each
 * one in the simulator, and `rankFixes` keeps those that really helped. Nothing is
 * suggested because it sounds right, only because the numbers got better.
 */
import {
  applyCommand,
  createComponent,
  getComponentTypeDef,
  type AalCommand,
  type AalComponent,
  type AalConnection,
  type AalDocument,
  type AalWorkload,
  placements,
} from '@artimus/aal-spec'
import { autoscalingOf } from './autoscaling'
import { estimateCost } from './cost'
import type { Fault } from './faults'
import { copiesLeft, lostPlaces } from './placement'
import { withoutCopies } from './standby'
import { simulateWorkload } from './simulate'
import type { StochasticResult } from './stochastic'
import { trafficOf } from './traffic'
import type { SimulationResult } from './types'

export interface Fix {
  id: string
  title: string
  why: string
  commands: AalCommand[]
}

export interface FixOutcome {
  /** Requests answered ÷ requests that arrived, 0–1. */
  served: number
  /** p95 in stochastic mode, the slowest path in analytical mode; null = unbounded. */
  latencyMs: number | null
  monthlyUsd: number
}

export interface TriedFix {
  fix: Fix
  doc: AalDocument
  outcome: FixOutcome
}

export const MAX_SUGGESTIONS = 3
/** New copies are sized so that the component runs at this load. */
const TARGET_LOAD = 0.7
const HOT = 0.8
/** Share of reads a new cache is assumed to answer. */
export const ASSUMED_HIT_RATE = 0.8
const MAX_HOT_COMPONENTS = 3
const MAX_COPIES = 500
const FAILING_SHARE = 0.05
const CACHEABLE = new Set(['relational_database', 'nosql_database', 'object_storage', 'search_index'])
/** Answers cannot be made up without these. */
const NEVER_OPTIONAL = new Set(['relational_database', 'nosql_database', 'object_storage'])

const isStochastic = (result: SimulationResult): result is StochasticResult => 'timeSeries' in result

export function outcomeOf(doc: AalDocument, workload: AalWorkload, result: SimulationResult): FixOutcome {
  const { monthlyUsd } = estimateCost(doc, workload)
  if (isStochastic(result)) {
    const { offeredRequests, completedRequests, latency } = result.summary
    return { served: offeredRequests > 0 ? completedRequests / offeredRequests : 1, latencyMs: latency?.p95Ms ?? null, monthlyUsd }
  }
  const { entryRateRps, throughputRps, endToEndLatencyMs } = result.summary
  return { served: entryRateRps > 0 ? throughputRps / entryRateRps : 1, latencyMs: endToEndLatencyMs, monthlyUsd }
}

/** Something is overloaded, running hot, or failing. */
export function needsFix(result: SimulationResult): boolean {
  return result.summary.bottleneckIds.length > 0 || result.summary.saturated || (isStochastic(result) && result.summary.errorRate > 0)
}

/* --------------------------------------------------------------- candidates */

interface HotComponent {
  component: AalComponent
  /** Copies it has now. */
  copies: number
  perCopyRps: number
  /** Copies that bring it to the target load. */
  needed: number
}

export function possibleFixes(doc: AalDocument, workload: AalWorkload, result: SimulationResult, faults: Fault[] = []): Fix[] {
  const hot = hotComponents(doc, workload, result, faults)
  return [...copyFixes(hot), ...(isStochastic(result) ? autoscalingFixes(hot, workload) : []), ...cacheFixes(doc, hot), ...connectionFixes(doc, result)]
}

function hotComponents(doc: AalDocument, workload: AalWorkload, result: SimulationResult, faults: Fault[]): HotComponent[] {
  const peak = isStochastic(result) ? trafficOf(workload.traffic).peak : 1
  const load = new Map(
    simulateWorkload(doc, { ...workload, arrivalRatePerSec: workload.arrivalRatePerSec * peak }).components.map((m) => [m.componentId, m.arrivalRateRps - (m.retryRateRps ?? 0)]),
  )
  const flagged = new Set(result.summary.bottleneckIds)
  const lost = lostPlaces(doc, faults)
  const onStandby = new Set(withoutCopies(doc, lost).filter((g) => g.standby).map((g) => g.component.id))
  const where = placements(doc)
  return doc.components
    .flatMap((component): (HotComponent & { load: number })[] => {
      const { capacityRps, replicas } = component.config
      if (typeof capacityRps !== 'number' || capacityRps <= 0) return []
      const scaling = autoscalingOf(component)
      const configured = typeof replicas === 'number' ? replicas : 1
      const copies = scaling ? scaling.max : configured
      const places = scaling ? [] : (where.get(component.id) ?? [])
      const remaining = onStandby.has(component.id) ? 1 : copiesLeft(configured, places, lost) / configured
      if (remaining === 0) return []
      const left = remaining * faults.reduce((min, f) => (f.kind === 'capacity_degradation' && f.targetId === component.id ? Math.min(min, f.remainingFraction) : min), 1)
      const perCopyRps = capacityRps / configured
      const demand = load.get(component.id) ?? 0
      const needed = Math.ceil(demand / (perCopyRps * left * TARGET_LOAD) - 1e-9)
      const utilization = demand / (perCopyRps * left * copies)
      if ((utilization < HOT && !flagged.has(component.id)) || needed <= copies || needed > MAX_COPIES) return []
      return [{ component, copies, perCopyRps, needed, load: utilization }]
    })
    .sort((a, b) => b.load - a.load)
    .slice(0, MAX_HOT_COMPONENTS)
}

function moreCopies({ component, perCopyRps, needed }: HotComponent): AalCommand {
  const { autoscaling } = component.config
  return {
    op: 'updateComponent',
    id: component.id,
    patch: { config: autoscaling ? { autoscaling: { ...autoscaling, maxReplicas: needed } } : { replicas: needed, capacityRps: Math.round(perCopyRps * needed * 100) / 100 } },
  }
}

const listed = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`)

function copyFixes(hot: HotComponent[]): Fix[] {
  const single = hot.map((h): Fix => {
    const { component, copies, needed } = h
    return {
      id: `copies-${component.id}`,
      title: component.config.autoscaling ? `Let ${component.name} grow to ${needed} copies instead of ${copies}` : `Run ${needed} copies of ${component.name} instead of ${copies}`,
      why: `${component.name} gets more requests than it can handle comfortably. ${needed} copies bring it to about ${TARGET_LOAD * 100}% load.${CACHEABLE.has(component.type) ? ' For a database, extra copies help reads; writes need sharding.' : ''}`,
      commands: [moreCopies(h)],
    }
  })
  if (hot.length < 2) return single
  return [
    ...single,
    {
      id: 'copies-all',
      title: `Run more copies of ${listed(hot.map((h) => h.component.name))}`,
      why: `Fixing only one moves the problem to the next: ${listed(hot.map((h) => `${h.component.name} needs ${h.needed}`))}.`,
      commands: hot.map(moreCopies),
    },
  ]
}

function autoscalingFixes(hot: HotComponent[], workload: AalWorkload): Fix[] {
  if (trafficOf(workload.traffic).steady) return []
  const scalable = hot.filter(({ component }) => !component.config.autoscaling && ['compute', 'router'].includes(getComponentTypeDef(component.type)?.simulationBehavior ?? ''))
  if (scalable.length === 0) return []
  return [
    {
      id: 'autoscaling',
      title: `Turn on autoscaling for ${listed(scalable.map((h) => h.component.name))}`,
      why: 'Traffic changes, so extra copies are only needed for part of the time. New ones take a while to start, so a sudden peak still hurts at first.',
      commands: scalable.map((h) => ({ op: 'updateComponent', id: h.component.id, patch: { config: { autoscaling: { minReplicas: h.copies, maxReplicas: h.needed } } } })),
    },
  ]
}

function freeId(taken: Set<string>, wanted: string): string {
  let id = wanted
  for (let i = 2; taken.has(id); i++) id = `${wanted}-${i}`
  taken.add(id)
  return id
}

function cacheFixes(doc: AalDocument, hot: HotComponent[]): Fix[] {
  const byId = new Map(doc.components.map((c) => [c.id, c]))
  const hasCache = new Set(doc.connections.filter((c) => byId.get(c.to)?.type === 'cache').map((c) => c.from))
  const taken = new Set([...doc.components, ...doc.connections].map((e) => e.id))
  return hot
    .filter((h) => CACHEABLE.has(h.component.type))
    .flatMap(({ component: store }): Fix[] => {
      const callers = doc.connections.filter((c) => {
        const caller = byId.get(c.from)
        return c.to === store.id && c.type === 'synchronous' && caller && !hasCache.has(caller.id) && getComponentTypeDef(caller.type)?.simulationBehavior === 'compute'
      })
      if (callers.length === 0) return []
      const from = byId.get(callers[0]!.from)!
      const cacheId = freeId(taken, `cache-${store.id}`)
      const middle = { x: Math.round((from.position.x + store.position.x) / 2), y: Math.round((from.position.y + store.position.y) / 2) - 120 }
      const cache = createComponent('cache', middle, cacheId, doc.components.map((c) => c.name))
      const added = new Map(callers.map((c) => [c.id, freeId(taken, `${c.id}-cache`)]))
      const callsOf = (c: AalConnection) => (typeof c.config.callsPerRequest === 'number' && c.config.callsPerRequest > 0 ? c.config.callsPerRequest : 1)
      const commands: AalCommand[] = [
        { op: 'addComponent', component: cache },
        ...callers.flatMap((c): AalCommand[] => [
          { op: 'connect', connection: { id: added.get(c.id)!, from: c.from, to: cacheId, type: 'synchronous', config: callsOf(c) === 1 ? {} : { callsPerRequest: callsOf(c) }, metadata: {} } },
          { op: 'updateConnection', id: c.id, patch: { config: { callsPerRequest: Math.round(callsOf(c) * (1 - ASSUMED_HIT_RATE) * 1000) / 1000 } } },
        ]),
      ]
      if (doc.requestTypes) {
        commands.push({ op: 'setRequestTypes', requestTypes: doc.requestTypes.map((t) => ({ ...t, connectionIds: [...t.connectionIds, ...t.connectionIds.flatMap((id) => added.get(id) ?? [])] })) })
      }
      return [
        {
          id: `cache-${store.id}`,
          title: `Put a cache in front of ${store.name}`,
          why: `Assumes ${ASSUMED_HIT_RATE * 100}% of the requests ask for something already in the cache. That fits data that is read often and changes rarely, not writes.`,
          commands,
        },
      ]
    })
}

function connectionFixes(doc: AalDocument, result: SimulationResult): Fix[] {
  const byId = new Map(doc.components.map((c) => [c.id, c]))
  const outcomes = new Map(isStochastic(result) ? result.outcomes.map((o) => [o.connectionId, o]) : [])
  const estimates = new Map(result.retries?.map((e) => [e.connectionId, e]))
  const troubled = doc.connections
    .flatMap((connection) => {
      const outcome = outcomes.get(connection.id)
      const failing = outcome ? outcome.failed / Math.max(1, outcome.calls) : (estimates.get(connection.id)?.failureChance ?? 0)
      const byUser = getComponentTypeDef(byId.get(connection.from)?.type ?? '')?.simulationBehavior === 'source'
      return failing > FAILING_SHARE && connection.type === 'synchronous' && !byUser ? [{ connection, failing }] : []
    })
    .sort((a, b) => b.failing - a.failing)
    .slice(0, 2)
  return troubled.flatMap(({ connection }): Fix[] => {
    const from = byId.get(connection.from)!
    const to = byId.get(connection.to)!
    const { retries, circuitBreaker, optional } = connection.config
    const patch = (config: Record<string, unknown>): AalCommand[] => [{ op: 'updateConnection', id: connection.id, patch: { config } }]
    return [
      ...(typeof retries === 'number' && retries > 0
        ? [{ id: `retries-${connection.id}`, title: `Stop retrying from ${from.name} to ${to.name}`, why: `Each failed call is tried up to ${retries} more ${retries === 1 ? 'time' : 'times'}, which adds load exactly when ${to.name} is struggling.`, commands: patch({ retries: null }) }]
        : []),
      ...(circuitBreaker
        ? []
        : [{ id: `breaker-${connection.id}`, title: `Add a circuit breaker from ${from.name} to ${to.name}`, why: `It stops calling ${to.name} for a few seconds when too many calls fail, so ${to.name} can recover.`, commands: patch({ circuitBreaker: {} }) }]),
      ...(optional || NEVER_OPTIONAL.has(to.type)
        ? []
        : [{ id: `optional-${connection.id}`, title: `Let ${from.name} answer without ${to.name}`, why: `Only if that makes sense for the user, such as a page without recommendations. A failed call then no longer fails the whole request.`, commands: patch({ optional: true }) }]),
    ]
  })
}

/* ------------------------------------------------------------------ results */

/** The design with a fix applied; null when it no longer fits the design. */
export function withFix(doc: AalDocument, fix: Fix): AalDocument | null {
  const result = applyCommand(doc, { op: 'batch', commands: fix.commands })
  return result.ok ? result.doc : null
}

function helped(before: FixOutcome, after: FixOutcome): boolean {
  const gain = after.served - before.served
  if (gain > 0.01) return true
  if (gain < -0.005 || after.latencyMs === null) return false
  return before.latencyMs === null || after.latencyMs <= before.latencyMs * 0.9
}

/** Fixes that made a clear difference, best first. */
export function rankFixes(before: FixOutcome, tried: TriedFix[]): TriedFix[] {
  const solved = (t: TriedFix) => t.outcome.served >= 0.99
  const wasFailing = before.served < 0.99
  return tried
    .filter((t) => helped(before, t.outcome))
    .sort((a, b) => {
      if (solved(a) !== solved(b)) return solved(a) ? -1 : 1
      if (!solved(a) && Math.abs(a.outcome.served - b.outcome.served) > 0.01) return b.outcome.served - a.outcome.served
      const cost = a.outcome.monthlyUsd - b.outcome.monthlyUsd
      const latency = (a.outcome.latencyMs ?? Infinity) - (b.outcome.latencyMs ?? Infinity)
      return wasFailing ? cost || latency || 0 : latency || cost || 0
    })
    .slice(0, MAX_SUGGESTIONS)
}
