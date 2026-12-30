/**
 * Compiles an AAL document into a routing graph for the analytical engine.
 * Dangling connections are dropped with a warning (the engine stays robust even
 * if validation was skipped). Topological ordering ignores back-edges so a cyclic
 * architecture still yields a finite propagation (with a CYCLE_DETECTED warning).
 */
import type { AalComponent, AalConnection, AalDocument, ConnectionType } from '@artimus/aal-spec'
import { meanDelay, networkDelays } from './placement'
import type { SimulationWarning } from './types'

export interface SimEdge {
  id: string
  from: string
  to: string
  type: ConnectionType
  /** Downstream calls generated per request that reaches `from` (default 1). */
  callsPerRequest: number
  /** Caller gives up on one try after this long (ms). */
  timeoutMs?: number
  /** Extra tries after a failure; 0 on asynchronous connections. */
  retries: number
  retryBackoffMs: number
  /** The caller carries on when this dependency fails. */
  optional: boolean
  breaker?: BreakerSettings
  /** Average extra time between zones and regions, there and back. Absent when there is none. */
  networkMs?: number
}

export interface BreakerSettings {
  failureThreshold: number
  windowSeconds: number
  minimumCalls: number
  openSeconds: number
}

export const CIRCUIT_BREAKER_DEFAULTS: BreakerSettings = { failureThreshold: 0.5, windowSeconds: 5, minimumCalls: 20, openSeconds: 5 }
export const DEFAULT_RETRY_BACKOFF_MS = 100
/** More tries than this only cost simulation time. */
export const MAX_RETRIES = 10

/** Retries, fallback, and breaker only mean something when the caller waits for an answer. */
function resilienceOf(connection: AalConnection): Pick<SimEdge, 'retries' | 'retryBackoffMs' | 'optional' | 'breaker'> {
  const { retries, retryBackoffMs, optional, circuitBreaker } = connection.config
  if (connection.type !== 'synchronous') return { retries: 0, retryBackoffMs: 0, optional: false }
  const setting = (key: keyof BreakerSettings): number => {
    const value = circuitBreaker?.[key]
    return typeof value === 'number' && value > 0 ? value : CIRCUIT_BREAKER_DEFAULTS[key]
  }
  return {
    retries: typeof retries === 'number' && retries > 0 ? Math.min(MAX_RETRIES, Math.floor(retries)) : 0,
    retryBackoffMs: typeof retryBackoffMs === 'number' && retryBackoffMs >= 0 ? retryBackoffMs : DEFAULT_RETRY_BACKOFF_MS,
    optional: optional === true,
    ...(circuitBreaker
      ? { breaker: { failureThreshold: Math.min(1, setting('failureThreshold')), windowSeconds: setting('windowSeconds'), minimumCalls: setting('minimumCalls'), openSeconds: setting('openSeconds') } }
      : {}),
  }
}

export interface CompiledGraph {
  components: Map<string, AalComponent>
  /** componentId → outgoing edges. */
  outgoing: Map<string, SimEdge[]>
  warnings: SimulationWarning[]
}

function callsPerRequest(connection: AalConnection): number {
  const raw = connection.config.callsPerRequest
  return typeof raw === 'number' && raw > 0 ? raw : 1
}

export function buildGraph(doc: AalDocument): CompiledGraph {
  const components = new Map(doc.components.map((c) => [c.id, c]))
  const outgoing = new Map<string, SimEdge[]>()
  for (const id of components.keys()) outgoing.set(id, [])
  const warnings: SimulationWarning[] = []
  const delays = networkDelays(doc)

  for (const connection of doc.connections) {
    if (!components.has(connection.from) || !components.has(connection.to)) {
      warnings.push({
        code: 'DANGLING_CONNECTION',
        message: `Connection ${connection.id} references a missing component; ignored.`,
        entityIds: [connection.id],
      })
      continue
    }
    outgoing.get(connection.from)!.push({
      id: connection.id,
      from: connection.from,
      to: connection.to,
      type: connection.type,
      callsPerRequest: callsPerRequest(connection),
      ...resilienceOf(connection),
      ...(typeof connection.config.timeoutMs === 'number' && connection.config.timeoutMs > 0
        ? { timeoutMs: connection.config.timeoutMs }
        : {}),
      ...(delays.has(connection.id) ? { networkMs: meanDelay(delays.get(connection.id)!) } : {}),
    })
  }

  return { components, outgoing, warnings }
}

/**
 * Depth-first topological order over the forward edges reachable from `entry`.
 * Returns the order (dependencies before dependents, back-edges excluded) and the
 * set of back-edge ids that form cycles.
 */
export function topologicalOrder(
  graph: CompiledGraph,
  entry: string,
): { order: string[]; backEdges: Set<string> } {
  const WHITE = 0
  const GREY = 1
  const BLACK = 2
  const color = new Map<string, number>()
  const order: string[] = []
  const backEdges = new Set<string>()

  const visit = (id: string): void => {
    color.set(id, GREY)
    for (const edge of graph.outgoing.get(id) ?? []) {
      const c = color.get(edge.to) ?? WHITE
      if (c === WHITE) visit(edge.to)
      else if (c === GREY) backEdges.add(edge.id) // edge into an ancestor → cycle
    }
    color.set(id, BLACK)
    order.push(id)
  }

  if (graph.components.has(entry)) visit(entry)
  order.reverse() // post-order reversed = topological order
  return { order, backEdges }
}
