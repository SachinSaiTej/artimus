/**
 * Failure injection. A fault is modelled as a transformation of the AAL document;
 * the unchanged analytical engine then runs on the degraded document. This keeps
 * the simulation core oblivious to faults and makes "normal vs degraded" a simple
 * matter of running with and without them.
 */
import { placements, type AalComponent, type AalDocument } from '@artimus/aal-spec'
import { copiesLeft, copiesOf, lostPlaces } from './placement'
import { movedTo, withoutCopies } from './standby'

/**
 * Optional time window (AAL 1.1). Only the stochastic engine uses it: the fault is
 * active from `startSeconds` (default 0) for `durationSeconds` (default: the rest
 * of the run). The analytical engine is steady-state and treats every fault as
 * permanently active.
 */
export interface FaultWindow {
  startSeconds?: number
  durationSeconds?: number
}

export type Fault = FaultWindow &
  (
    | { kind: 'component_outage'; targetId: string }
    | { kind: 'connection_outage'; targetId: string }
    | { kind: 'capacity_degradation'; targetId: string; remainingFraction: number }
    | { kind: 'latency_increase'; targetId: string; addMs?: number; factor?: number }
    /** The copies in this zone, or in this region and its zones, are gone. */
    | { kind: 'zone_outage'; targetId: string }
    | { kind: 'region_outage'; targetId: string }
  )

export type FaultKind = Fault['kind']

export const FAULT_KINDS: FaultKind[] = [
  'component_outage',
  'connection_outage',
  'capacity_degradation',
  'latency_increase',
  'zone_outage',
  'region_outage',
]

function degradeComponent(component: AalComponent, faults: Fault[]): AalComponent {
  let config = component.config
  for (const fault of faults) {
    if (fault.targetId !== component.id) continue
    if (fault.kind === 'capacity_degradation' && typeof config.capacityRps === 'number') {
      config = { ...config, capacityRps: Math.max(0, config.capacityRps * fault.remainingFraction) }
    }
    if (fault.kind === 'latency_increase') {
      const base = typeof config.processingLatencyMs === 'number' ? config.processingLatencyMs : 0
      config = { ...config, processingLatencyMs: base * (fault.factor ?? 1) + (fault.addMs ?? 0) }
    }
  }
  return config === component.config ? component : { ...component, config }
}

/** The document without the lost places: components keep the copies they have elsewhere, or run as their standby copy. */
function withoutPlaces(doc: AalDocument, lost: ReadonlySet<string>): { doc: AalDocument; downIds: string[] } {
  const where = placements(doc)
  const gone = withoutCopies(doc, lost)
  const downIds = gone.filter((g) => !g.standby).map((g) => g.component.id)
  const goneIds = new Set(gone.map((g) => g.component.id))
  const components = doc.components.map((component) => {
    const places = where.get(component.id) ?? []
    if (goneIds.has(component.id) || !places.some((p) => lost.has(p.id))) return component
    // Once it has settled, autoscaling has replaced the lost copies in the other places.
    if (component.config.autoscaling && typeof component.config.capacityRps === 'number') return component
    const copies = copiesOf(component)
    const left = copiesLeft(copies, places, lost)
    if (left === copies) return component
    const { capacityRps } = component.config
    return { ...component, config: { ...component.config, replicas: left, ...(typeof capacityRps === 'number' ? { capacityRps: (capacityRps * left) / copies } : {}) } }
  })
  const moved = movedTo(doc, new Map(gone.flatMap((g) => (g.standby ? [[g.component.id, g.standby.region.id] as const] : []))))
  return { doc: { ...moved, components, groups: moved.groups.filter((g) => !lost.has(g.id)) }, downIds }
}

/** Return a new document with the faults applied (outages removed, others degraded). */
export function applyFaults(original: AalDocument, faults: Fault[]): AalDocument {
  if (faults.length === 0) return original
  const lost = lostPlaces(original, faults)
  const { doc, downIds } = lost.size > 0 ? withoutPlaces(original, lost) : { doc: original, downIds: [] }

  const downComponents = new Set([
    ...faults.filter((f) => f.kind === 'component_outage').map((f) => f.targetId),
    ...downIds,
  ])
  const downConnections = new Set(
    faults.filter((f) => f.kind === 'connection_outage').map((f) => f.targetId),
  )

  const components = doc.components
    .filter((c) => !downComponents.has(c.id))
    .map((c) => degradeComponent(c, faults))

  const connections = doc.connections.filter(
    (c) => !downConnections.has(c.id) && !downComponents.has(c.from) && !downComponents.has(c.to),
  )

  return { ...doc, components, connections }
}
