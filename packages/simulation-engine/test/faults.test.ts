import { describe, it, expect } from 'vitest'
import {
  createEmptyAalDocument,
  type AalComponent,
  type AalConnection,
  type AalDocument,
} from '@artimus/aal-spec'
import { applyFaults, simulateWorkload, type Fault } from '../src/index'

function comp(id: string, config: Record<string, unknown> = {}): AalComponent {
  return { id, type: 'service', name: id, position: { x: 0, y: 0 }, config, metadata: {} }
}
function conn(id: string, from: string, to: string): AalConnection {
  return { id, from, to, type: 'synchronous', config: {}, metadata: {} }
}
function doc(components: AalComponent[], connections: AalConnection[] = []): AalDocument {
  return { ...createEmptyAalDocument({ id: 's', name: 'S' }), components, connections }
}

describe('applyFaults', () => {
  it('component outage removes the component and its connections', () => {
    const d = doc([comp('a'), comp('b'), comp('c')], [conn('e1', 'a', 'b'), conn('e2', 'b', 'c')])
    const out = applyFaults(d, [{ kind: 'component_outage', targetId: 'b' }])
    expect(out.components.map((c) => c.id)).toEqual(['a', 'c'])
    expect(out.connections).toHaveLength(0)
  })

  it('connection outage removes just that edge', () => {
    const d = doc([comp('a'), comp('b')], [conn('e1', 'a', 'b')])
    const out = applyFaults(d, [{ kind: 'connection_outage', targetId: 'e1' }])
    expect(out.connections).toHaveLength(0)
    expect(out.components).toHaveLength(2)
  })

  it('capacity degradation scales capacity', () => {
    const d = doc([comp('a', { capacityRps: 1000 })])
    const out = applyFaults(d, [{ kind: 'capacity_degradation', targetId: 'a', remainingFraction: 0.25 }])
    expect(out.components[0]!.config.capacityRps).toBe(250)
  })

  it('latency increase adds and scales processing time', () => {
    const d = doc([comp('a', { processingLatencyMs: 10 })])
    const out = applyFaults(d, [{ kind: 'latency_increase', targetId: 'a', factor: 2, addMs: 5 }])
    expect(out.components[0]!.config.processingLatencyMs).toBe(25)
  })

  it('is a no-op for an empty fault list', () => {
    const d = doc([comp('a')])
    expect(applyFaults(d, [])).toBe(d)
  })
})

describe('simulateWorkload with faults', () => {
  it('degrading capacity raises utilization', () => {
    const d = doc([comp('svc', { capacityRps: 1000, processingLatencyMs: 10 })])
    const healthy = simulateWorkload(d, { entryComponentId: 'svc', arrivalRatePerSec: 500 })
    const faults: Fault[] = [{ kind: 'capacity_degradation', targetId: 'svc', remainingFraction: 0.5 }]
    const degraded = simulateWorkload(d, { entryComponentId: 'svc', arrivalRatePerSec: 500 }, { faults })
    expect(healthy.components[0]!.utilization).toBeCloseTo(0.5, 6)
    expect(degraded.components[0]!.utilization).toBeCloseTo(1.0, 6)
    expect(degraded.components[0]!.status).toBe('overloaded')
  })

  it('component outage cuts downstream load to zero', () => {
    const d = doc(
      [comp('a', { capacityRps: 1000 }), comp('b', { capacityRps: 1000 }), comp('c', { capacityRps: 1000 })],
      [conn('e1', 'a', 'b'), conn('e2', 'b', 'c')],
    )
    const degraded = simulateWorkload(
      d,
      { entryComponentId: 'a', arrivalRatePerSec: 100 },
      { faults: [{ kind: 'component_outage', targetId: 'b' }] },
    )
    expect(degraded.components.map((c) => c.componentId)).toEqual(['a', 'c'])
    expect(degraded.components.find((c) => c.componentId === 'c')!.arrivalRateRps).toBe(0)
  })
})
