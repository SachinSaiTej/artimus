/**
 * Static availability model (AAL 1.1) and single-point-of-failure detection.
 *
 * Model (educational approximation, documented in SIMULATION_MODEL.md):
 *  - One instance of a component is up with probability A (`config.availability`,
 *    else the catalogue default — flagged `assumed`).
 *  - With `replicas` = r independent instances and perfect failover, the component
 *    is up unless all are down: A_eff = 1 − (1 − A)^r.
 *    With autoscaling, r is the minimum number of copies: only those are always there.
 *  - A request needs every component it reaches over SYNCHRONOUS connections
 *    (fan-out calls all dependencies), so system availability is the product of
 *    A_eff over the components synchronously reachable from the entry. Async,
 *    replication, and optional connections decouple the caller and are excluded.
 *  - Clients (the user's device) and grouping/boundary components are not part of
 *    the serving path and are excluded.
 *  - SPOF: a component on that synchronous path with a single replica.
 */
import { getComponentTypeDef, baseAvailabilityOf, type AalDocument } from '@artimus/aal-spec'
import { autoscalingOf } from './autoscaling'
import { buildGraph } from './graph'

export interface ComponentAvailability {
  componentId: string
  name: string
  type: string
  /** Single-instance availability. */
  base: number
  /** True when `base` is the catalogue default rather than configured. */
  assumed: boolean
  replicas: number
  /** 1 − (1 − base)^replicas */
  effective: number
  /** On the synchronous serving path from the entry. */
  critical: boolean
  /** Critical and not redundant (replicas = 1). */
  spof: boolean
}

export interface AvailabilityReport {
  entryComponentId: string
  /** Product of effective availability over critical components (0–1). */
  systemAvailability: number
  /** −log10(1 − A): 3 ≈ 99.9 %. Infinity when A = 1. */
  nines: number
  downtimeMinutesPerYear: number
  components: ComponentAvailability[]
  criticalIds: string[]
  spofIds: string[]
  /** Critical component with the lowest effective availability (the weakest link). */
  weakestId: string | null
}

const MINUTES_PER_YEAR = 365 * 24 * 60
const EXCLUDED_BEHAVIORS = new Set(['source', 'group'])

function replicasOf(value: unknown): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 ? value : 1
}

export function computeAvailability(doc: AalDocument, entryComponentId: string): AvailabilityReport | null {
  const graph = buildGraph(doc)
  if (!graph.components.has(entryComponentId)) return null

  // Synchronous reachability from the entry (cycles are fine for reachability).
  const reachable = new Set<string>([entryComponentId])
  const stack = [entryComponentId]
  while (stack.length) {
    const id = stack.pop()!
    for (const edge of graph.outgoing.get(id) ?? []) {
      if (edge.type !== 'synchronous' || edge.optional || reachable.has(edge.to)) continue
      reachable.add(edge.to)
      stack.push(edge.to)
    }
  }

  const components = doc.components.map((c): ComponentAvailability => {
    const { value: base, assumed } = baseAvailabilityOf(c.type, c.config.availability)
    const replicas = autoscalingOf(c)?.min ?? replicasOf(c.config.replicas)
    const effective = 1 - (1 - base) ** replicas
    const behavior = getComponentTypeDef(c.type)?.simulationBehavior
    const critical = reachable.has(c.id) && !(behavior && EXCLUDED_BEHAVIORS.has(behavior))
    return { componentId: c.id, name: c.name, type: c.type, base, assumed, replicas, effective, critical, spof: critical && replicas === 1 }
  })

  const critical = components.filter((c) => c.critical)
  const systemAvailability = critical.reduce((product, c) => product * c.effective, 1)
  const weakest = critical.reduce<ComponentAvailability | null>(
    (worst, c) => (worst === null || c.effective < worst.effective ? c : worst),
    null,
  )

  return {
    entryComponentId,
    systemAvailability,
    nines: systemAvailability >= 1 ? Infinity : -Math.log10(1 - systemAvailability),
    downtimeMinutesPerYear: (1 - systemAvailability) * MINUTES_PER_YEAR,
    components,
    criticalIds: critical.map((c) => c.componentId),
    spofIds: critical.filter((c) => c.spof).map((c) => c.componentId),
    weakestId: weakest?.componentId ?? null,
  }
}
