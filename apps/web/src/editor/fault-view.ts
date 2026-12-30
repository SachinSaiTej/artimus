/**
 * UI helpers for failure injection: labels, sensible defaults per fault kind, and
 * computing which components a fault actually impacted (by diffing a healthy run
 * against a degraded run). Pure + testable.
 */
import type { Fault, FaultKind, SimulationResult } from '@artimus/simulation-engine'

export const FAULT_KIND_LABELS: Record<FaultKind, string> = {
  component_outage: 'Component outage',
  connection_outage: 'Connection outage',
  capacity_degradation: 'Capacity degradation',
  latency_increase: 'Latency increase',
  zone_outage: 'Lose a zone',
  region_outage: 'Lose a region',
}

/** A reasonable starting fault for a kind + target. */
export function defaultFault(kind: FaultKind, targetId: string): Fault {
  switch (kind) {
    case 'capacity_degradation':
      return { kind, targetId, remainingFraction: 0.5 }
    case 'latency_increase':
      return { kind, targetId, factor: 1, addMs: 50 }
    default:
      return { kind, targetId }
  }
}

export function describeFault(fault: Fault, label: (id: string) => string): string {
  return describeFaultEffect(fault, label) + describeFaultWindow(fault)
}

/** " @20s for 10s" / " from 20s" / "" — the optional stochastic-mode time window. */
export function describeFaultWindow(fault: Fault): string {
  const { startSeconds, durationSeconds } = fault
  if (startSeconds === undefined && durationSeconds === undefined) return ''
  const start = startSeconds ?? 0
  return durationSeconds === undefined ? ` from ${start}s` : ` @${start}s for ${durationSeconds}s`
}

function describeFaultEffect(fault: Fault, label: (id: string) => string): string {
  switch (fault.kind) {
    case 'component_outage':
      return `${label(fault.targetId)} down`
    case 'zone_outage':
    case 'region_outage':
      return `${label(fault.targetId)} lost`
    case 'connection_outage':
      return `${label(fault.targetId)} link down`
    case 'capacity_degradation':
      return `${label(fault.targetId)} capacity ×${fault.remainingFraction}`
    case 'latency_increase':
      return `${label(fault.targetId)} latency ×${fault.factor ?? 1}+${fault.addMs ?? 0}ms`
  }
}

/**
 * Components changed by the faults: removed (outaged), or whose status / utilization
 * / arrival rate differs between the healthy and degraded runs.
 */
export function computeImpactedComponents(
  healthy: SimulationResult,
  degraded: SimulationResult,
): Set<string> {
  const impacted = new Set<string>()
  const degradedById = new Map(degraded.components.map((c) => [c.componentId, c]))

  for (const h of healthy.components) {
    const d = degradedById.get(h.componentId)
    if (!d) {
      impacted.add(h.componentId) // removed by an outage
      continue
    }
    const utilChanged = Math.abs((h.utilization ?? 0) - (d.utilization ?? 0)) > 1e-6
    const rateChanged = Math.abs(h.arrivalRateRps - d.arrivalRateRps) > 1e-6
    if (h.status !== d.status || utilChanged || rateChanged) impacted.add(h.componentId)
  }
  return impacted
}
