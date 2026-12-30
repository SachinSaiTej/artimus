/**
 * Analytical, deterministic simulation of an AAL architecture under a workload.
 *
 * Model:
 *  - Flow propagation: the entry arrival rate flows along every connection; a
 *    fan-out replicates load to each dependency, a fan-in sums it. `callsPerRequest`
 *    on a connection scales it (default 1).
 *  - Queueing: each component is an M/M/1-style station. With service time
 *    S = processingLatencyMs and capacity μ = capacityRps, utilization ρ = λ/μ and
 *    response time Rc = S / (1 − ρ). ρ ≥ 1 ⇒ overloaded (unbounded).
 *  - Latency follows SYNCHRONOUS edges only (async/replication decouple the caller);
 *    end-to-end latency is the slowest synchronous path from the entry.
 *  - Retries add load: a steady-state estimate of tries per call (retry-load.ts).
 *  - Request types: each type's share follows only its own connections (routes.ts).
 *  - Autoscaling: the number of copies it settles at under this load.
 *  - Regions and zones: calls between them take longer (placement.ts).
 *  - Throughput is the entry rate scaled down by the tightest bottleneck (min 1/ρ).
 *
 * Deterministic ⇒ reproducible: same document + workload ⇒ identical result.
 */
import type { AalComponent, AalDocument, AalScenario, AalWorkload } from '@artimus/aal-spec'
import { autoscalingOf, settledCopies } from './autoscaling'
import { applyFaults } from './faults'
import { outageOf } from './outage'
import { buildGraph, topologicalOrder, type CompiledGraph, type SimEdge } from './graph'
import { estimateRetries, usesRetries } from './retry-load'
import { addLoads, buildRoutes, cycleWarnings, routeLoad, type Route } from './routes'
import type {
  ComponentMetrics,
  ComponentStatus,
  RequestTypeMetrics,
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

/** Shares of the traffic do not always add up to exactly the capacity, and 99.99999999999999% is full. */
const FULL_WITHIN = 1e-9

/** One component at a given load. */
export function componentMetrics(
  component: AalComponent,
  arrivalRateRps: number,
  warningUtilization: number = DEFAULT_WARNING_UTILIZATION,
): ComponentMetrics {
  const scaling = autoscalingOf(component)
  const copies = scaling ? settledCopies(scaling, arrivalRateRps) : 0
  const serviceRateRps = scaling ? scaling.perCopyRps * copies : capacityOf(component)
  const serviceTimeMs = serviceTimeOf(component)

  let utilization: number | null = null
  let waitTimeMs: number | null = 0
  let responseTimeMs: number | null = serviceTimeMs
  let status: ComponentStatus = 'ok'

  if (serviceRateRps !== null) {
    utilization = arrivalRateRps / serviceRateRps
    if (Math.abs(utilization - 1) < FULL_WITHIN) utilization = 1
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
    ...(scaling ? { copies: { min: copies, max: copies, average: copies } } : {}),
  }
}

/** Longest synchronous path of response time from `entry`; null if that path saturates. */
function endToEndLatency(
  route: Route,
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
    for (const edge of route.outgoing.get(id) ?? []) {
      if (edge.type !== 'synchronous') continue
      const answer = visit(edge.to)
      if (answer === null) {
        memo.set(id, null)
        return null
      }
      const child = answer + (edge.networkMs ?? 0)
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
    const result = emptyResult(scenarioId, seed, entry, entryRate, components, warnings)
    return doc.components.some((c) => c.id === entry) ? { ...result, summary: { ...result.summary, outage: { failedShare: 1, causeIds: [entry] } } } : result
  }

  const { routes, warnings: routeWarnings } = buildRoutes(effectiveDoc, graph, entry)
  warnings.push(...cycleWarnings(routes, 'Architecture contains a cycle; back-edges were ignored for flow and latency.'), ...routeWarnings)

  const loadWith = (tries?: ReadonlyMap<string, number>) => addLoads(routes.map((route) => routeLoad(route, entry, entryRate, tries)))
  const normal = loadWith()
  const normalLoad = normal.byComponent
  let load = normalLoad
  let retries: SimulationResult['retries']
  if (usesRetries(graph)) {
    let computedFor = ''
    const { order, backEdges } = topologicalOrder(graph, entry)
    const metricsAt = (component: AalComponent, tries: ReadonlyMap<string, number>) => {
      const key = [...tries.values()].join()
      if (key !== computedFor) [load, computedFor] = [loadWith(tries).byComponent, key]
      return componentMetrics(component, load.get(component.id) ?? 0, warningUtilization)
    }
    const usage = (edge: SimEdge) => {
      const callers = normalLoad.get(edge.from) ?? 0
      return callers > 0 ? (normal.byConnection.get(edge.id) ?? 0) / (callers * edge.callsPerRequest) : 0
    }
    const estimates = estimateRetries(graph, order, backEdges, metricsAt, routes[0]!.type ? usage : undefined)
    load = loadWith(new Map([...estimates].map(([id, e]) => [id, e.tries]))).byComponent
    retries = [...estimates.values()].filter((e) => e.tries > 1 + 1e-9 || e.breakerTrips)
  }
  const components = effectiveDoc.components.map((c) => {
    const metrics = componentMetrics(c, load.get(c.id) ?? 0, warningUtilization)
    const extra = metrics.arrivalRateRps - (normalLoad.get(c.id) ?? 0)
    return extra > 1e-6 ? { ...metrics, retryRateRps: extra } : metrics
  })
  warnings.push(...retryWarnings(components, retries ?? [], graph))

  // Throughput: scale each route's rate by its tightest capped bottleneck (min 1/ρ).
  const metricsById = new Map(components.map((m) => [m.componentId, m]))
  const responseById = new Map(components.map((m) => [m.componentId, m.responseTimeMs]))
  const outages = effectiveDoc === doc ? [] : buildRoutes(doc, buildGraph(doc), entry).routes.map((route) => outageOf(route, entry, effectiveDoc))
  const byRoute = routes.map((route, i) => {
    const answered = 1 - (outages[i]?.failedShare ?? 0)
    let minInverseRho = Infinity
    for (const id of route.order) {
      const m = metricsById.get(id)!
      if (m.serviceRateRps !== null && m.arrivalRateRps > 0) minInverseRho = Math.min(minInverseRho, m.serviceRateRps / m.arrivalRateRps)
    }
    const rate = entryRate * route.share
    return {
      route,
      entryRateRps: rate,
      throughputRps: (minInverseRho === Infinity ? rate : rate * Math.min(1, minInverseRho)) * answered,
      endToEndLatencyMs: answered > 0 ? endToEndLatency(route, entry, responseById) : null,
    }
  })
  const failedShare = outages.reduce((sum, o, i) => sum + o.failedShare * routes[i]!.share, 0)
  const throughputRps = byRoute.reduce((sum, r) => sum + r.throughputRps, 0)
  const latencies = byRoute.map((r) => r.endToEndLatencyMs)
  const endToEndLatencyMs = latencies.some((l) => l === null) ? null : Math.max(...(latencies as number[]))
  const requestTypes = byRoute.flatMap(({ route, ...metrics }): RequestTypeMetrics[] => (route.type ? [{ typeId: route.type.id, name: route.type.name, share: route.share, ...metrics }] : []))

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
      ...(failedShare > 0 ? { outage: { failedShare, causeIds: [...new Set(outages.flatMap((o) => o.causeIds))] } } : {}),
    },
    components,
    warnings,
    ...(retries?.length ? { retries } : {}),
    ...(requestTypes.length ? { requestTypes } : {}),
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
