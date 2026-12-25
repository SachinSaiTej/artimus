/**
 * Compiles an AAL document into a routing graph for the analytical engine.
 * Dangling connections are dropped with a warning (the engine stays robust even
 * if validation was skipped). Topological ordering ignores back-edges so a cyclic
 * architecture still yields a finite propagation (with a CYCLE_DETECTED warning).
 */
import type { AalComponent, AalConnection, AalDocument, ConnectionType } from '@artimus/aal-spec'
import type { SimulationWarning } from './types'

export interface SimEdge {
  id: string
  from: string
  to: string
  type: ConnectionType
  /** Downstream calls generated per request that reaches `from` (default 1). */
  callsPerRequest: number
  /** Caller gives up after this long (ms); stochastic mode only. */
  timeoutMs?: number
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
      ...(typeof connection.config.timeoutMs === 'number' && connection.config.timeoutMs > 0
        ? { timeoutMs: connection.config.timeoutMs }
        : {}),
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
