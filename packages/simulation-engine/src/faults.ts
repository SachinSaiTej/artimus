/**
 * Failure injection. A fault is modelled as a transformation of the AAL document;
 * the unchanged analytical engine then runs on the degraded document. This keeps
 * the simulation core oblivious to faults and makes "normal vs degraded" a simple
 * matter of running with and without them.
 */
import type { AalComponent, AalDocument } from '@artimus/aal-spec'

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
  )

export type FaultKind = Fault['kind']

export const FAULT_KINDS: FaultKind[] = [
  'component_outage',
  'connection_outage',
  'capacity_degradation',
  'latency_increase',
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

/** Return a new document with the faults applied (outages removed, others degraded). */
export function applyFaults(doc: AalDocument, faults: Fault[]): AalDocument {
  if (faults.length === 0) return doc

  const downComponents = new Set(
    faults.filter((f) => f.kind === 'component_outage').map((f) => f.targetId),
  )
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
