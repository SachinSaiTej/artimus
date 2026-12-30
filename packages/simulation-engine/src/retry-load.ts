/**
 * Steady-state estimate of the extra load retries cause, for the analytical mode.
 *
 * A try fails when it takes longer than the timeout (response times are treated as
 * exponential, as in M/M/1), when the target's full queue drops it, or when
 * something the target needs fails. With failure chance p and r retries a call
 * becomes 1 + p + … + p^r tries. More tries raise the load, which raises p, so the
 * numbers are repeated until they settle. Starting from the load without retries
 * and only ever going up finds the state a system reaches from normal traffic.
 */
import type { AalComponent } from '@artimus/aal-spec'
import type { CompiledGraph, SimEdge } from './graph'
import type { ComponentMetrics } from './types'

export interface EdgeRetryEstimate {
  connectionId: string
  /** Average tries per call, 1 = no retries. */
  tries: number
  /** Chance that one try fails, 0–1. */
  failureChance: number
  /** The circuit breaker would open, so retries are left out. */
  breakerTrips: boolean
}

const MAX_ROUNDS = 200
const SETTLED = 1e-6

export function usesRetries(graph: CompiledGraph): boolean {
  return [...graph.outgoing.values()].some((edges) => edges.some((e) => e.retries > 0))
}

export function estimateRetries(
  graph: CompiledGraph,
  order: readonly string[],
  backEdges: ReadonlySet<string>,
  metricsAt: (component: AalComponent, tries: ReadonlyMap<string, number>) => ComponentMetrics,
  /** Part of the requests at the caller that use a connection, 0–1. Below 1 only with request types. */
  usage: (edge: SimEdge) => number = () => 1,
): Map<string, EdgeRetryEstimate> {
  const estimates = new Map<string, EdgeRetryEstimate>()
  const tries = new Map<string, number>()
  const forward = (id: string): SimEdge[] => (graph.outgoing.get(id) ?? []).filter((e) => e.type === 'synchronous' && !backEdges.has(e.id) && usage(e) > 0)

  for (let round = 0; round < MAX_ROUNDS; round++) {
    let change = 0
    /** Response time including dependencies (ms), and the chance the answer is a failure. */
    const answer = new Map<string, { timeMs: number; failure: number }>()
    for (const id of [...order].reverse()) {
      const component = graph.components.get(id)!
      const m = metricsAt(component, tries)
      const queue = component.config.queueCapacity
      const bounded = typeof queue === 'number'
      const over = m.utilization !== null && m.utilization >= 1
      const ownTime = !over ? m.responseTimeMs! : bounded ? m.serviceTimeMs + (queue / m.serviceRateRps!) * 1000 : Infinity
      let success = over && bounded ? 1 / m.utilization! : 1
      let slowest = 0
      for (const edge of forward(id)) {
        const own = answer.get(edge.to)!
        const target = edge.networkMs ? { ...own, timeMs: own.timeMs + edge.networkMs } : own
        // A queue that keeps growing makes every call late; without a timeout the caller just waits.
        const late = edge.timeoutMs === undefined ? 0 : target.timeMs === Infinity ? 1 : target.timeMs === 0 ? 0 : Math.exp(-edge.timeoutMs / target.timeMs)
        const failureChance = 1 - (1 - late) * (1 - target.failure)
        const previous = estimates.get(edge.id)
        const callRate = m.arrivalRateRps * edge.callsPerRequest * usage(edge)
        const breakerTrips = previous?.breakerTrips || (edge.breaker !== undefined && failureChance >= edge.breaker.failureThreshold && callRate * edge.breaker.windowSeconds >= edge.breaker.minimumCalls)
        let expected = 0
        for (let i = 0; i <= (breakerTrips ? 0 : edge.retries); i++) expected += failureChance ** i
        // Only ever up, except that an open breaker stops retries for good.
        const next = breakerTrips ? 1 : Math.max(expected, previous?.tries ?? 1)
        change = Math.max(change, Math.abs(next - (previous?.tries ?? 1)))
        estimates.set(edge.id, { connectionId: edge.id, tries: next, failureChance, breakerTrips })
        tries.set(edge.id, next)
        if (!edge.optional) success *= 1 - usage(edge) * failureChance ** (breakerTrips ? 1 : edge.retries + 1)
        slowest = Math.max(slowest, Math.min(target.timeMs, edge.timeoutMs ?? Infinity))
      }
      answer.set(id, { timeMs: ownTime + slowest, failure: 1 - success })
    }
    if (change < SETTLED) break
  }
  return estimates
}
