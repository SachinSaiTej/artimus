/**
 * Explanation interface: metric definitions, model
 * assumptions, and per-component evidence for a simulation result — the same
 * structured data the UI renders today and a future AI will cite, so neither
 * has to reverse-engineer the model.
 *
 * Evidence is derived from (document, result) after the run, so the result
 * contract and stored run history are unchanged. Pass the same `faults` the run
 * used: evidence is computed on the same degraded document.
 */
import type { AalDocument } from '@artimus/aal-spec'
import { applyFaults, type Fault } from './faults'
import { buildGraph } from './graph'
import { addLoads, buildRoutes, routeLoad } from './routes'
import type { ComponentMetrics, ComponentStatus, SimulationResult } from './types'

export const METRIC_KEYS = [
  'entryRateRps',
  'throughputRps',
  'endToEndLatencyMs',
  'arrivalRateRps',
  'serviceRateRps',
  'utilization',
  'serviceTimeMs',
  'waitTimeMs',
  'responseTimeMs',
] as const
export type MetricKey = (typeof METRIC_KEYS)[number]

export interface MetricDefinition {
  label: string
  symbol?: string
  unit: string
  formula: string
  description: string
}

export const METRIC_DEFINITIONS: Record<MetricKey, MetricDefinition> = {
  entryRateRps: {
    label: 'Entry rate',
    unit: 'requests/s',
    formula: 'workload.arrivalRatePerSec',
    description: 'Offered load arriving at the entry component.',
  },
  throughputRps: {
    label: 'Throughput',
    unit: 'requests/s',
    formula: 'entry rate × min(1, min over components of μ/λ)',
    description: 'Requests the system completes per second; the tightest bottleneck caps it.',
  },
  endToEndLatencyMs: {
    label: 'End-to-end latency',
    unit: 'ms',
    formula: 'max over synchronous paths from the entry of Σ (Rc + delay between zones and regions)',
    description: 'Latency of the slowest synchronous call chain (parallel calls → max, sequential hops → sum). Unbounded (—) if a component on that path is overloaded.',
  },
  arrivalRateRps: {
    label: 'Arrival',
    symbol: 'λ',
    unit: 'requests/s',
    formula: 'Σ over inbound connections of λ(caller) × callsPerRequest × tries',
    description: 'Load reaching this component. Fan-out copies load to every dependency; fan-in sums it.',
  },
  serviceRateRps: {
    label: 'Capacity',
    symbol: 'μ',
    unit: 'requests/s',
    formula: 'config.capacityRps',
    description: 'Requests/s the component can serve before saturating. Unset = uncapped (infinite).',
  },
  utilization: {
    label: 'Utilization',
    symbol: 'ρ',
    unit: 'ratio',
    formula: 'ρ = λ / μ',
    description: 'Fraction of capacity in use. ≥ 0.8 is flagged as a warning, ≥ 1 is overloaded.',
  },
  serviceTimeMs: {
    label: 'Service time',
    symbol: 'S',
    unit: 'ms',
    formula: 'config.processingLatencyMs',
    description: 'Time to process one request with no queueing.',
  },
  waitTimeMs: {
    label: 'Wait',
    symbol: 'Wq',
    unit: 'ms',
    formula: 'Wq = Rc − S',
    description: 'Time spent queueing before service. Unbounded (—) when overloaded.',
  },
  responseTimeMs: {
    label: 'Response',
    symbol: 'Rc',
    unit: 'ms',
    formula: 'Rc = S / (1 − ρ)',
    description: 'Queueing + service time (M/M/1-style). Grows sharply as ρ → 1.',
  },
}

/** What the analytical model assumes — shown next to results and cited in explanations. */
export const MODEL_ASSUMPTIONS: string[] = [
  'Steady state: results describe long-run averages, not warm-up or bursts.',
  'Each component is an M/M/1-style station: Rc = S / (1 − ρ). This is conservative for multi-threaded services.',
  'Fan-out copies every request to each dependency (callsPerRequest scales it); fan-in sums load.',
  'Only synchronous connections add latency; asynchronous and replication connections decouple the caller.',
  'Retries add an estimated extra load; timeouts matter only for that estimate. A latency entered on a connection is not used.',
  'Calls between zones and regions take the extra time set for the design; copies are spread evenly over their zones.',
  'Changing traffic and copies being added over time need Stochastic mode; here autoscaling has already settled.',
  'A request fails when something it needs is down. Other errors, and circuit breakers opening and closing, need Stochastic mode.',
  'Cycles are broken by ignoring back-edges for flow and latency.',
  'An approximation for design exploration — not a production performance prediction.',
]

export interface Inflow {
  fromId: string
  fromName: string
  connectionId: string
  rateRps: number
  /** Share of this component's arrival rate, 0–1. */
  share: number
}

export interface ComponentEvidence {
  componentId: string
  name: string
  isEntry: boolean
  status: ComponentStatus
  /** Where this component's load comes from, largest first. */
  inflows: Inflow[]
  /** The model's formulas with this component's numbers substituted. */
  calculations: { metric: MetricKey; expression: string }[]
  /** Plain-language reasons behind the status / bottleneck flag. */
  reasons: string[]
}

export interface ExplainOptions {
  faults?: Fault[]
  warningUtilization?: number
}

export function explainComponent(
  doc: AalDocument,
  result: SimulationResult,
  componentId: string,
  options: ExplainOptions = {},
): ComponentEvidence | null {
  const metrics = result.components.find((m) => m.componentId === componentId)
  if (!metrics) return null
  const warningUtilization = options.warningUtilization ?? 0.8
  const effectiveDoc = options.faults?.length ? applyFaults(doc, options.faults) : doc
  const entryId = result.summary.entryComponentId
  const nameById = new Map(result.components.map((m) => [m.componentId, m.name]))

  const graph = buildGraph(effectiveDoc)
  const inflows: Inflow[] = []
  const tries = new Map(result.retries?.map((e) => [e.connectionId, e.tries]))
  const { routes } = buildRoutes(effectiveDoc, graph, entryId)
  const { byConnection } = addLoads(routes.map((route) => routeLoad(route, entryId, result.summary.entryRateRps, tries)))
  for (const [fromId, edges] of graph.outgoing) {
    for (const edge of edges) {
      if (edge.to !== componentId) continue
      const rateRps = byConnection.get(edge.id) ?? 0
      if (rateRps <= 0) continue
      inflows.push({ fromId, fromName: nameById.get(fromId) ?? fromId, connectionId: edge.id, rateRps, share: 0 })
    }
  }
  const total = metrics.arrivalRateRps
  for (const inflow of inflows) inflow.share = total > 0 ? inflow.rateRps / total : 0
  inflows.sort((a, b) => b.rateRps - a.rateRps)

  return {
    componentId,
    name: metrics.name,
    isEntry: componentId === entryId,
    status: metrics.status,
    inflows,
    calculations: calculations(metrics),
    reasons: reasons(metrics, result, componentId === entryId, inflows, warningUtilization),
  }
}

const n = (value: number, digits = 2) => Number(value.toFixed(digits)).toLocaleString('en-US')

function calculations(m: ComponentMetrics): ComponentEvidence['calculations'] {
  const out: ComponentEvidence['calculations'] = []
  if (m.serviceRateRps === null) {
    out.push({ metric: 'utilization', expression: 'ρ undefined — no capacity set (uncapped)' })
    out.push({ metric: 'responseTimeMs', expression: `Rc = S = ${n(m.serviceTimeMs)} ms` })
    return out
  }
  const rho = m.utilization ?? 0
  out.push({
    metric: 'utilization',
    expression: `ρ = λ / μ = ${n(m.arrivalRateRps)} / ${n(m.serviceRateRps)} = ${n(rho, 3)}`,
  })
  out.push({
    metric: 'responseTimeMs',
    expression:
      m.responseTimeMs === null
        ? `Rc = S / (1 − ρ) → unbounded (ρ ≥ 1)`
        : `Rc = S / (1 − ρ) = ${n(m.serviceTimeMs)} / (1 − ${n(rho, 3)}) = ${n(m.responseTimeMs)} ms`,
  })
  if (m.waitTimeMs !== null) {
    out.push({
      metric: 'waitTimeMs',
      expression: `Wq = Rc − S = ${n(m.responseTimeMs ?? 0)} − ${n(m.serviceTimeMs)} = ${n(m.waitTimeMs)} ms`,
    })
  }
  return out
}

function reasons(
  m: ComponentMetrics,
  result: SimulationResult,
  isEntry: boolean,
  inflows: Inflow[],
  warningUtilization: number,
): string[] {
  const out: string[] = []
  if (isEntry) out.push(`Traffic enters here at ${n(result.summary.entryRateRps)} rps.`)
  else if (m.arrivalRateRps === 0) out.push('Receives no load from the entry point (not reachable, or only via a failed/cut path).')
  else if (inflows.length > 1) {
    out.push(`Fan-in: load from ${inflows.length} callers sums to ${n(m.arrivalRateRps)} rps (largest: ${inflows[0]!.fromName}, ${Math.round(inflows[0]!.share * 100)}%).`)
  }

  if (m.copies) out.push(`Autoscaling settles at ${m.copies.max} ${m.copies.max === 1 ? 'copy' : 'copies'} under this load.`)
  if (m.retryRateRps) out.push(`${n(m.retryRateRps)} of its ${n(m.arrivalRateRps)} rps are retries of failed or late calls.`)

  if (m.serviceRateRps === null) {
    out.push('No capacityRps set, so it is treated as infinitely scalable and can never be a bottleneck.')
  } else if (m.status === 'overloaded') {
    out.push(`Overloaded: λ ${n(m.arrivalRateRps)} rps ≥ μ ${n(m.serviceRateRps)} rps, so the queue grows without bound.`)
    out.push(`It can complete at most ${n(m.serviceRateRps)} rps; raise capacityRps above ${n(m.arrivalRateRps)} or reduce the load reaching it.`)
  } else if (m.status === 'warning') {
    const factor = 1 / (1 - (m.utilization ?? 0))
    out.push(`Running hot: ρ ${n(m.utilization ?? 0, 3)} ≥ ${warningUtilization} warning threshold; queueing multiplies service time by ${n(factor, 1)}×.`)
  } else {
    out.push(`Healthy: ρ ${n(m.utilization ?? 0, 3)} is below the ${warningUtilization} warning threshold.`)
  }

  const rank = result.summary.bottleneckIds.indexOf(m.componentId)
  if (rank === 0) out.push('This is the tightest bottleneck in the system.')
  else if (rank > 0) out.push(`Bottleneck #${rank + 1} by utilization.`)
  return out
}
