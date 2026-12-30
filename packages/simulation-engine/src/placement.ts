/**
 * Regions and zones: where copies run, what is left when a place is lost, and how
 * much longer calls between places take.
 *
 *  - Copies are spread evenly over a component's places, in the order of the document.
 *  - A lost region takes its zones with it.
 *  - A call stays in the caller's region when the target has a copy there. Inside the
 *    region it goes to any copy, so with three zones two calls in three change zone.
 */
import { NETWORK_DEFAULTS, placements, placesOf, regionOf, type AalComponent, type AalDocument, type AalPlace } from '@artimus/aal-spec'
import { autoscalingOf } from './autoscaling'
import type { Fault } from './faults'

export const isPlaceFault = (fault: Fault): boolean => fault.kind === 'zone_outage' || fault.kind === 'region_outage'

export function lostPlaces(doc: AalDocument, faults: readonly Fault[]): Set<string> {
  const targets = new Set(faults.filter(isPlaceFault).map((f) => f.targetId))
  if (targets.size === 0) return targets
  const places = placesOf(doc)
  return new Set(places.filter((p) => targets.has(p.id) || targets.has(regionOf(p, places) ?? '')).map((p) => p.id))
}

export function spreadCopies(copies: number, places: readonly AalPlace[]): { place: AalPlace; copies: number }[] {
  const each = Math.floor(copies / places.length)
  return places.map((place, i) => ({ place, copies: each + (i < copies % places.length ? 1 : 0) }))
}

export function copiesOf(component: AalComponent): number {
  const { replicas } = component.config
  return autoscalingOf(component)?.initial ?? (typeof replicas === 'number' && replicas >= 1 ? Math.floor(replicas) : 1)
}

/** Copies that are not in a lost place. */
export function copiesLeft(copies: number, places: readonly AalPlace[], lost: ReadonlySet<string>): number {
  if (places.length === 0) return copies
  return spreadCopies(copies, places).reduce((sum, s) => sum + (lost.has(s.place.id) ? 0 : s.copies), 0)
}

/** How often calls on a connection leave the zone or the region, and what that costs. */
export interface NetworkDelay {
  zoneChance: number
  regionChance: number
  zoneMs: number
  regionMs: number
}

export const meanDelay = (d: NetworkDelay): number => d.zoneChance * d.zoneMs + d.regionChance * d.regionMs

/** connectionId → delay, only for connections that have one. */
export function networkDelays(doc: AalDocument, lost: ReadonlySet<string> = new Set()): Map<string, NetworkDelay> {
  const out = new Map<string, NetworkDelay>()
  const where = placements(doc)
  if (where.size === 0) return out
  const places = placesOf(doc)
  const zoneMs = doc.network?.betweenZonesMs ?? NETWORK_DEFAULTS.betweenZonesMs
  const regionMs = doc.network?.betweenRegionsMs ?? NETWORK_DEFAULTS.betweenRegionsMs
  const running = new Map(
    doc.components.map((c) => [
      c.id,
      spreadCopies(copiesOf(c), where.get(c.id) ?? [])
        .filter((s) => s.copies > 0 && !lost.has(s.place.id))
        .map((s) => ({ ...s, region: regionOf(s.place, places) })),
    ]),
  )
  for (const { id, from, to } of doc.connections) {
    const callers = running.get(from) ?? []
    const targets = running.get(to) ?? []
    let calls = 0
    let zones = 0
    let regions = 0
    for (const caller of callers) {
      const near = targets.filter((t) => t.region === caller.region)
      const reached = near.length > 0 ? near : targets
      const total = reached.reduce((sum, t) => sum + t.copies, 0)
      calls += caller.copies
      for (const target of reached) {
        const part = (caller.copies * target.copies) / total
        if (near.length === 0) regions += part
        else if (caller.place.kind === 'zone' && target.place.kind === 'zone' && caller.place.id !== target.place.id) zones += part
      }
    }
    if (zones + regions === 0 || targets.length === 0) continue
    const delay = { zoneChance: zones / calls, regionChance: regions / calls, zoneMs, regionMs }
    if (meanDelay(delay) > 0) out.set(id, delay)
  }
  return out
}
