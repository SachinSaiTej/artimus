/**
 * Analytical, deterministic simulation of an AAL architecture under a workload.
 *
 * Model (Phase 1):
 *  - Flow propagation: the entry arrival rate flows along every connection; a
 *    fan-out replicates load to each dependency, a fan-in sums it. `callsPerRequest`
 *    on a connection scales it (default 1).
 *  - Queueing: each component is an M/M/1-style station. With service time
 *    S = processingLatencyMs and capacity μ = capacityRps, utilization ρ = λ/μ and
 *    response time Rc = S / (1 − ρ). ρ ≥ 1 ⇒ overloaded (unbounded).
 *  - Latency follows SYNCHRONOUS edges only (async/replication decouple the caller);
 *    end-to-end latency is the slowest synchronous path from the entry.
 *  - Retries add load: a steady-state estimate of tries per call (retry-load.ts).
 *  - Throughput is the entry rate scaled down by the tightest bottleneck (min 1/ρ).
 *
 * Deterministic ⇒ reproducible: same document + workload ⇒ identical result.
 */
import type { AalComponent, AalDocument, AalScenario, AalWorkload } from '@artimus/aal-spec'
import { applyFaults } from './faults'
import { buildGraph, topologicalOrder, type CompiledGraph } from './graph'
import { estimateRetries, usesRetries } from './retry-load'
import type {
  ComponentMetrics,
  ComponentStatus,
  SimulationOptions,
  SimulationResult,
  SimulationWarning,
} from './types'

const DEFAULT_WARNING_UTILIZATION = 0.8

function capacityOf(component: AalComponent): number | null {
  const cap = component.config.capacityRps
  return typeof cap === 'number' && cap > 0 ? cap : null
}

function serviceTimeOf(component: AalComponent): number {
  const s = component.config.processingLatencyMs
  return typeof s === 'number' && s >= 0 ? s : 0
}

/** Offered load per component via topological flow propagation (back-edges skipped). */
function propagateLoad(
  graph: CompiledGraph,
  order: string[],
  backEdges: Set<string>,
  entry: string,
  entryRate: number,
  tries: ReadonlyMap<string, number> = new Map(),
): Map<string, number> {
  const load = new Map<string, number>()
  for (const id of graph.components.keys()) load.set(id, 0)
  load.set(entry, entryRate)
  for (const id of order) {
    const incoming = load.get(id) ?? 0
    for (const edge of graph.outgoing.get(id) ?? []) {
      if (backEdges.has(edge.id)) continue
      load.set(edge.to, (load.get(edge.to) ?? 0) + incoming * edge.callsPerRequest * (tries.get(edge.id) ?? 1))
    }
  }
  return load
}

function componentMetrics(
  component: AalComponent,
  arrivalRateRps: number,
  warningUtilization: number,
): ComponentMetrics {
  const serviceRateRps = capacityOf(component)
  const serviceTimeMs = serviceTimeOf(component)

  let utilization: number | null = null
  let waitTimeMs: number | null = 0
  let responseTimeMs: number | null = serviceTimeMs
  let status: ComponentStatus = 'ok'

  if (serviceRateRps !== null) {
    utilization = arrivalRateRps / serviceRateRps
    if (utilization >= 1) {
      waitTimeMs = null
      responseTimeMs = null
      status = 'overloaded'
    } else {
      responseTimeMs = serviceTimeMs / (1 - utilization)
      waitTimeMs = responseTimeMs - serviceTimeMs
      status = utilization >= warningUtilization ? 'warning' : 'ok'
    }
  }

  return {
    componentId: component.id,
    name: component.name,
    type: component.type,
    arrivalRateRps,
    serviceRateRps,
    utilization,
    serviceTimeMs,
    waitTimeMs,
    responseTimeMs,
    status,
  }
}

/** Longest synchronous path of response time from `entry`; null if that path saturates. */
function endToEndLatency(
  graph: CompiledGraph,
  backEdges: Set<string>,
  entry: string,
  responseById: Map<string, number | null>,
): number | null {
  const memo = new Map<string, number | null>()
  const visit = (id: string): number | null => {
    if (memo.has(id)) return memo.get(id)!
    const own = responseById.get(id)
    if (own === null || own === undefined) {
      memo.set(id, null)
      return null
    }
    memo.set(id, own) // guard against cycles mid-DFS
    let downstreamMax = 0
    for (const edge of graph.outgoing.get(id) ?? []) {
      if (edge.type !== 'synchronous' || backEdges.has(edge.id)) continue
      const child = visit(edge.to)
      if (child === null) {
        memo.set(id, null)
        return null
      }
      if (child > downstreamMax) downstreamMax = child
    }
    const total = own + downstreamMax
    memo.set(id, total)
    return total
  }
  return visit(entry)
}

function retryWarnings(components: ComponentMetrics[], retries: NonNullable<SimulationResult['retries']>, graph: CompiledGraph): SimulationWarning[] {
  const whole = (value: number) => Math.round(value).toLocaleString('en-US')
  const nameOf = (id: string) => graph.components.get(id)?.name ?? id
  const edges = new Map([...graph.outgoing.values()].flat().map((e) => [e.id, e]))
  const out: SimulationWarning[] = []
  for (const m of components) {
    if (!m.retryRateRps || m.serviceRateRps === null || m.arrivalRateRps < m.serviceRateRps) continue
    const normal = m.arrivalRateRps - m.retryRateRps
    if (normal >= m.serviceRateRps) continue
    out.push({
      code: 'RETRY_OVERLOAD',
      message: `Retries overload ${m.name}: ${whole(normal)} requests/s of normal load become ${whole(m.arrivalRateRps)}, more than its capacity of ${whole(m.serviceRateRps)}.`,
      entityIds: [m.componentId, ...retries.filter((e) => edges.get(e.connectionId)?.to === m.componentId).map((e) => e.connectionId)],
    })
  }
  for (const e of retries.filter((r) => r.breakerTrips)) {
    const edge = edges.get(e.connectionId)!
    out.push({
      code: 'BREAKER_WOULD_OPEN',
      message: `The circuit breaker from ${nameOf(edge.from)} to ${nameOf(edge.to)} would open, so its retries are not counted here. Use Stochastic mode to see it open and close.`,
      entityIds: [e.connectionId],
    })
  }
  return out
}

function emptyResult(
  scenarioId: string,
  seed: number,
  entry: string,
  entryRate: number,
  components: ComponentMetrics[],
  warnings: SimulationWarning[],
): SimulationResult {
  return {
    scenarioId,
    seed,
    summary: {
      entryComponentId: entry,
      entryRateRps: entryRate,
      throughputRps: 0,
      endToEndLatencyMs: null,
      saturated: false,
      bottleneckIds: [],
    },
    components,
    warnings,
  }
}

/** Run the analytical simulation for an explicit workload. */
export function simulateWorkload(
  doc: AalDocument,
  workload: AalWorkload,
  options: SimulationOptions = {},
  scenarioId = 'adhoc',
): SimulationResult {
  const seed = options.seed ?? 0
  const warningUtilization = options.warningUtilization ?? DEFAULT_WARNING_UTILIZATION
  const effectiveDoc = options.faults?.length ? applyFaults(doc, options.faults) : doc
  const graph = buildGraph(effectiveDoc)
  const warnings: SimulationWarning[] = [...graph.warnings]
  const entry = workload.entryComponentId
  const entryRate = workload.arrivalRatePerSec

  if (!graph.components.has(entry)) {
    warnings.push({
      code: 'UNKNOWN_ENTRY',
      message: `Workload entry component '${entry}' does not exist.`,
      entityIds: [entry],
    })
    const components = effectiveDoc.components.map((c) => componentMetrics(c, 0, warningUtilization))
    return emptyResult(scenarioId, seed, entry, entryRate, components, warnings)
  }

  const { order, backEdges } = topologicalOrder(graph, entry)
  if (backEdges.size > 0) {
    warnings.push({
      code: 'CYCLE_DETECTED',
      message: 'Architecture contains a cycle; back-edges were ignored for flow and latency.',
      entityIds: [...backEdges],
    })
  }

  const normalLoad = propagateLoad(graph, order, backEdges, entry, entryRate)
  let load = normalLoad
  let retries: SimulationResult['retries']
  if (usesRetries(graph)) {
    let computedFor = ''
    const estimates = estimateRetries(graph, order, backEdges, (component, tries) => {
      const key = [...tries.values()].join()
      if (key !== computedFor) [load, computedFor] = [propagateLoad(graph, order, backEdges, entry, entryRate, tries), key]
      return componentMetrics(component, load.get(component.id) ?? 0, warningUtilization)
    })
    load = propagateLoad(graph, order, backEdges, entry, entryRate, new Map([...estimates].map(([id, e]) => [id, e.tries])))
    retries = [...estimates.values()].filter((e) => e.tries > 1 + 1e-9 || e.breakerTrips)
  }
  const components = effectiveDoc.components.map((c) => {
    const metrics = componentMetrics(c, load.get(c.id) ?? 0, warningUtilization)
    const extra = metrics.arrivalRateRps - (normalLoad.get(c.id) ?? 0)
    return extra > 1e-6 ? { ...metrics, retryRateRps: extra } : metrics
  })
  warnings.push(...retryWarnings(components, retries ?? [], graph))

  // Throughput: scale the entry rate by the tightest capped bottleneck (min 1/ρ).
  let minInverseRho = Infinity
  for (const m of components) {
    if (m.serviceRateRps !== null && m.arrivalRateRps > 0) {
      minInverseRho = Math.min(minInverseRho, m.serviceRateRps / m.arrivalRateRps)
    }
  }
  const throughputRps =
    minInverseRho === Infinity ? entryRate : entryRate * Math.min(1, minInverseRho)

  const responseById = new Map(components.map((m) => [m.componentId, m.responseTimeMs]))
  const endToEndLatencyMs = endToEndLatency(graph, backEdges, entry, responseById)

  const saturated = components.some((m) => m.utilization !== null && m.utilization >= 1)
  const bottleneckIds = components
    .filter((m) => m.utilization !== null && m.utilization >= warningUtilization)
    .sort((a, b) => (b.utilization ?? 0) - (a.utilization ?? 0))
    .map((m) => m.componentId)

  return {
    scenarioId,
    seed,
    summary: {
      entryComponentId: entry,
      entryRateRps: entryRate,
      throughputRps,
      endToEndLatencyMs,
      saturated,
      bottleneckIds,
    },
    components,
    warnings,
    ...(retries?.length ? { retries } : {}),
  }
}

/** Run a named AAL scenario (uses its workload + seed). */
export function simulateScenario(
  doc: AalDocument,
  scenario: AalScenario,
  options: SimulationOptions = {},
): SimulationResult {
  if (!scenario.workload) {
    return emptyResult(
      scenario.id,
      options.seed ?? scenario.seed ?? 0,
      '',
      0,
      doc.components.map((c) => componentMetrics(c, 0, DEFAULT_WARNING_UTILIZATION)),
      [
        {
          code: 'NO_WORKLOAD',
          message: `Scenario '${scenario.id}' has no workload; nothing to simulate.`,
          entityIds: [scenario.id],
        },
      ],
    )
  }
  return simulateWorkload(
    doc,
    scenario.workload,
    { seed: scenario.seed, ...options },
    scenario.id,
  )
}
