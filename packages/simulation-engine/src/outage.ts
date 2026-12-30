/** How many requests cannot be answered because something they need is down. */
import type { AalDocument } from '@artimus/aal-spec'
import type { Route } from './routes'

export interface Outage {
  /** Part of the requests of this route that fail, 0–1. */
  failedShare: number
  /** The components and connections that are down and needed. */
  causeIds: string[]
}

/**
 * `route` as it is without failures. A request fails when a synchronous call it makes fails
 * and is not optional, as in stochastic mode; `callsPerRequest` below 1 means that only some requests make the call.
 */
export function outageOf(route: Route, entry: string, left: AalDocument): Outage {
  const components = new Set(left.components.map((c) => c.id))
  const connections = new Set(left.connections.map((c) => c.id))
  const causes = new Set<string>()
  const memo = new Map<string, number>()
  const answered = (id: string): number => {
    if (!components.has(id)) {
      causes.add(id)
      return 0
    }
    const known = memo.get(id)
    if (known !== undefined) return known
    let share = 1
    for (const edge of route.outgoing.get(id) ?? []) {
      if (edge.type !== 'synchronous' || edge.optional || edge.callsPerRequest <= 0) continue
      let call = 0
      if (!components.has(edge.to) || connections.has(edge.id)) call = answered(edge.to)
      else causes.add(edge.id)
      const whole = Math.floor(edge.callsPerRequest)
      share *= call ** whole * (1 - (edge.callsPerRequest - whole) * (1 - call))
    }
    memo.set(id, share)
    return share
  }
  return { failedShare: 1 - answered(entry), causeIds: [...causes] }
}
