import { describe, it, expect } from 'vitest'
import type { SimulationResult, ComponentMetrics, Fault } from '@artimus/simulation-engine'
import {
  FAULT_KIND_LABELS,
  defaultFault,
  describeFault,
  computeImpactedComponents,
} from '@/editor/fault-view'

function metric(overrides: Partial<ComponentMetrics> & { componentId: string }): ComponentMetrics {
  return {
    componentId: overrides.componentId,
    name: overrides.name ?? overrides.componentId,
    type: overrides.type ?? 'service',
    arrivalRateRps: overrides.arrivalRateRps ?? 0,
    serviceRateRps: overrides.serviceRateRps ?? 100,
    utilization: overrides.utilization ?? 0,
    serviceTimeMs: overrides.serviceTimeMs ?? 0,
    waitTimeMs: overrides.waitTimeMs ?? 0,
    responseTimeMs: overrides.responseTimeMs ?? 0,
    status: overrides.status ?? 'ok',
  }
}

function result(components: ComponentMetrics[]): SimulationResult {
  return {
    scenarioId: 'default',
    seed: 1,
    summary: {
      entryComponentId: 'a',
      entryRateRps: 0,
      throughputRps: 0,
      endToEndLatencyMs: 0,
      saturated: false,
      bottleneckIds: [],
    },
    components,
    warnings: [],
  }
}

describe('FAULT_KIND_LABELS', () => {
  it('has a label for every fault kind', () => {
    for (const kind of ['component_outage', 'connection_outage', 'capacity_degradation', 'latency_increase'] as const) {
      expect(FAULT_KIND_LABELS[kind]).toBeTruthy()
    }
  })
})

describe('defaultFault', () => {
  it('seeds capacity degradation at half capacity', () => {
    const f = defaultFault('capacity_degradation', 'x')
    expect(f).toEqual({ kind: 'capacity_degradation', targetId: 'x', remainingFraction: 0.5 })
  })

  it('seeds latency increase with an additive default', () => {
    const f = defaultFault('latency_increase', 'x')
    expect(f).toMatchObject({ kind: 'latency_increase', targetId: 'x', addMs: 50 })
  })

  it('outage kinds carry only the target', () => {
    expect(defaultFault('component_outage', 'x')).toEqual({ kind: 'component_outage', targetId: 'x' })
  })
})

describe('describeFault', () => {
  const label = (id: string) => id.toUpperCase()

  it('describes each kind with the resolved label', () => {
    const cases: Array<[Fault, string]> = [
      [{ kind: 'component_outage', targetId: 'a' }, 'A down'],
      [{ kind: 'connection_outage', targetId: 'a' }, 'A link down'],
      [{ kind: 'capacity_degradation', targetId: 'a', remainingFraction: 0.5 }, 'A capacity ×0.5'],
      [{ kind: 'latency_increase', targetId: 'a', factor: 2, addMs: 10 }, 'A latency ×2+10ms'],
    ]
    for (const [fault, text] of cases) expect(describeFault(fault, label)).toBe(text)
  })
})

describe('computeImpactedComponents', () => {
  it('flags components removed in the degraded run', () => {
    const healthy = result([metric({ componentId: 'a' }), metric({ componentId: 'b' })])
    const degraded = result([metric({ componentId: 'a' })])
    expect(computeImpactedComponents(healthy, degraded)).toEqual(new Set(['b']))
  })

  it('flags components whose status, utilization, or arrival rate shifted', () => {
    const healthy = result([
      metric({ componentId: 'a', status: 'ok', utilization: 0.4 }),
      metric({ componentId: 'b', arrivalRateRps: 100 }),
      metric({ componentId: 'c', utilization: 0.2 }),
    ])
    const degraded = result([
      metric({ componentId: 'a', status: 'overloaded', utilization: 1.2 }),
      metric({ componentId: 'b', arrivalRateRps: 250 }),
      metric({ componentId: 'c', utilization: 0.2 }),
    ])
    expect(computeImpactedComponents(healthy, degraded)).toEqual(new Set(['a', 'b']))
  })

  it('returns empty when nothing changed', () => {
    const healthy = result([metric({ componentId: 'a', utilization: 0.4 })])
    const degraded = result([metric({ componentId: 'a', utilization: 0.4 })])
    expect(computeImpactedComponents(healthy, degraded).size).toBe(0)
  })
})

describe('describeFaultWindow', () => {
  it('describes the optional stochastic time window', () => {
    const label = (id: string) => id
    expect(describeFault({ kind: 'component_outage', targetId: 'db' }, label)).toBe('db down')
    expect(describeFault({ kind: 'component_outage', targetId: 'db', startSeconds: 20, durationSeconds: 10 }, label)).toBe('db down @20s for 10s')
    expect(describeFault({ kind: 'component_outage', targetId: 'db', startSeconds: 20 }, label)).toBe('db down from 20s')
    expect(describeFault({ kind: 'component_outage', targetId: 'db', durationSeconds: 5 }, label)).toBe('db down @0s for 5s')
  })
})
