/**
 * The ways requests travel through a design. Without request types there is one
 * route that follows every connection. With them each type has its own route, made
 * of its own connections only, so a cycle or a slow call in one type does not
 * touch the others.
 */
import type { AalDocument } from '@artimus/aal-spec'
import { topologicalOrder, type CompiledGraph, type SimEdge } from './graph'
import type { SimulationWarning } from './types'

export interface Route {
  /** null: the design has no request types. */
  type: { id: string; name: string } | null
  /** Part of all requests, 0–1. */
  share: number
  /** componentId → the connections this route follows; without the ones that close a cycle. */
  outgoing: Map<string, SimEdge[]>
  /** Reachable components, callers before what they call. */
  order: string[]
  backEdges: Set<string>
}

function routeOf(graph: CompiledGraph, entry: string, type: Route['type'], share: number, uses: (edge: SimEdge) => boolean): Route {
  const used = new Map([...graph.outgoing].map(([id, edges]) => [id, edges.filter(uses)]))
  const { order, backEdges } = topologicalOrder({ ...graph, outgoing: used }, entry)
  return { type, share, order, backEdges, outgoing: new Map([...used].map(([id, edges]) => [id, edges.filter((e) => !backEdges.has(e.id))])) }
}

export function buildRoutes(doc: AalDocument, graph: CompiledGraph, entry: string): { routes: Route[]; warnings: SimulationWarning[] } {
  const types = (doc.requestTypes ?? []).filter((t) => t.share > 0)
  if (types.length === 0) return { routes: [routeOf(graph, entry, null, 1, () => true)], warnings: [] }
  const total = types.reduce((sum, t) => sum + t.share, 0)
  const routes = types.map((t) => {
    const ids = new Set(t.connectionIds)
    return routeOf(graph, entry, { id: t.id, name: t.name }, t.share / total, (edge) => ids.has(edge.id))
  })
  const lost = graph.components.has(entry) ? routes.filter((r) => r.order.length <= 1) : []
  return {
    routes,
    warnings: lost.map((r) => ({
      code: 'REQUEST_TYPE_STOPS_AT_ENTRY',
      message: `"${r.type!.name}" uses no connection that starts at ${graph.components.get(entry)!.name}, so its requests stop there.`,
      entityIds: [entry],
    })),
  }
}

export function cycleWarnings(routes: readonly Route[], message: string): SimulationWarning[] {
  const ids = [...new Set(routes.flatMap((r) => [...r.backEdges]))]
  return ids.length > 0 ? [{ code: 'CYCLE_DETECTED', message, entityIds: ids }] : []
}

export interface RouteLoad {
  /** componentId → requests/s of this route. */
  byComponent: Map<string, number>
  /** connectionId → calls/s of this route, retries included. */
  byConnection: Map<string, number>
}

/** Offered load of one route: a fan-out copies it to each dependency, a fan-in sums it. */
export function routeLoad(route: Route, entry: string, entryRate: number, tries: ReadonlyMap<string, number> = new Map()): RouteLoad {
  const byComponent = new Map<string, number>([[entry, entryRate * route.share]])
  const byConnection = new Map<string, number>()
  for (const id of route.order) {
    const incoming = byComponent.get(id) ?? 0
    for (const edge of route.outgoing.get(id) ?? []) {
      const calls = incoming * edge.callsPerRequest * (tries.get(edge.id) ?? 1)
      byConnection.set(edge.id, calls)
      byComponent.set(edge.to, (byComponent.get(edge.to) ?? 0) + calls)
    }
  }
  return { byComponent, byConnection }
}

export function addLoads(loads: readonly RouteLoad[]): RouteLoad {
  if (loads.length === 1) return loads[0]!
  const sum = (maps: Map<string, number>[]) => {
    const out = new Map<string, number>()
    for (const map of maps) for (const [id, value] of map) out.set(id, (out.get(id) ?? 0) + value)
    return out
  }
  return { byComponent: sum(loads.map((l) => l.byComponent)), byConnection: sum(loads.map((l) => l.byConnection)) }
}
