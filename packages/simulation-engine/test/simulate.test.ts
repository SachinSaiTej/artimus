import { describe, it, expect } from 'vitest'
import {
  createEmptyAalDocument,
  type AalComponent,
  type AalConnection,
  type AalDocument,
  type ConnectionType,
} from '@artimus/aal-spec'
import { simulateScenario, simulateWorkload } from '../src/index'

function comp(
  id: string,
  type: string,
  config: { capacityRps?: number; processingLatencyMs?: number; [k: string]: unknown } = {},
): AalComponent {
  return { id, type, name: id, position: { x: 0, y: 0 }, config, metadata: {} }
}
function conn(
  id: string,
  from: string,
  to: string,
  type: ConnectionType = 'synchronous',
  config: Record<string, unknown> = {},
): AalConnection {
  return { id, from, to, type, config, metadata: {} }
}
function doc(components: AalComponent[], connections: AalConnection[]): AalDocument {
  return { ...createEmptyAalDocument({ id: 's', name: 'S' }), components, connections }
}

describe('simulateWorkload — queueing', () => {
  it('uncapped component: response = service time, no saturation', () => {
    const d = doc([comp('a', 'client', { processingLatencyMs: 20 })], [])
    const r = simulateWorkload(d, { entryComponentId: 'a', arrivalRatePerSec: 100 })
    const a = r.components[0]!
    expect(a.utilization).toBeNull()
    expect(a.responseTimeMs).toBe(20)
    expect(r.summary.throughputRps).toBe(100)
    expect(r.summary.saturated).toBe(false)
    expect(r.summary.endToEndLatencyMs).toBe(20)
  })

  it('capped component: ρ = λ/μ and Rc = S/(1−ρ)', () => {
    const d = doc([comp('a', 'service', { capacityRps: 200, processingLatencyMs: 10 })], [])
    const r = simulateWorkload(d, { entryComponentId: 'a', arrivalRatePerSec: 100 })
    const a = r.components[0]!
    expect(a.utilization).toBeCloseTo(0.5, 10)
    expect(a.responseTimeMs).toBeCloseTo(20, 10)
    expect(a.waitTimeMs).toBeCloseTo(10, 10)
    expect(a.status).toBe('ok')
  })

  it('flags warning near capacity', () => {
    const d = doc([comp('a', 'service', { capacityRps: 100, processingLatencyMs: 10 })], [])
    const r = simulateWorkload(d, { entryComponentId: 'a', arrivalRatePerSec: 90 })
    expect(r.components[0]!.utilization).toBeCloseTo(0.9, 10)
    expect(r.components[0]!.status).toBe('warning')
  })
})

describe('simulateWorkload — flow propagation', () => {
  it('pipeline sums end-to-end latency along synchronous edges', () => {
    const d = doc(
      [
        comp('client', 'client', { processingLatencyMs: 0 }),
        comp('svc', 'service', { capacityRps: 200, processingLatencyMs: 10 }),
        comp('db', 'relational_database', { capacityRps: 100, processingLatencyMs: 5 }),
      ],
      [conn('e1', 'client', 'svc'), conn('e2', 'svc', 'db')],
    )
    const r = simulateWorkload(d, { entryComponentId: 'client', arrivalRatePerSec: 50 })
    const svc = r.components.find((c) => c.componentId === 'svc')!
    const db = r.components.find((c) => c.componentId === 'db')!
    expect(svc.arrivalRateRps).toBe(50)
    expect(db.arrivalRateRps).toBe(50)
    // Rc: client 0, svc 10/0.75=13.333, db 5/0.5=10 → 23.333
    expect(r.summary.endToEndLatencyMs).toBeCloseTo(23.3333, 3)
    expect(r.summary.saturated).toBe(false)
    expect(r.summary.throughputRps).toBe(50)
  })

  it('fan-out replicates load to each dependency', () => {
    const d = doc(
      [comp('svc', 'service'), comp('cache', 'cache'), comp('db', 'relational_database')],
      [conn('e1', 'svc', 'cache'), conn('e2', 'svc', 'db')],
    )
    const r = simulateWorkload(d, { entryComponentId: 'svc', arrivalRatePerSec: 100 })
    expect(r.components.find((c) => c.componentId === 'cache')!.arrivalRateRps).toBe(100)
    expect(r.components.find((c) => c.componentId === 'db')!.arrivalRateRps).toBe(100)
  })

  it('fan-in sums load from multiple callers', () => {
    const d = doc(
      [comp('c', 'client'), comp('s1', 'service'), comp('s2', 'service'), comp('db', 'relational_database')],
      [conn('e1', 'c', 's1'), conn('e2', 'c', 's2'), conn('e3', 's1', 'db'), conn('e4', 's2', 'db')],
    )
    const r = simulateWorkload(d, { entryComponentId: 'c', arrivalRatePerSec: 100 })
    expect(r.components.find((x) => x.componentId === 'db')!.arrivalRateRps).toBe(200)
  })

  it('callsPerRequest scales downstream load', () => {
    const d = doc(
      [comp('svc', 'service'), comp('db', 'relational_database')],
      [conn('e1', 'svc', 'db', 'synchronous', { callsPerRequest: 3 })],
    )
    const r = simulateWorkload(d, { entryComponentId: 'svc', arrivalRatePerSec: 100 })
    expect(r.components.find((c) => c.componentId === 'db')!.arrivalRateRps).toBe(300)
  })

  it('async edges carry load but not latency', () => {
    const d = doc(
      [
        comp('svc', 'service', { processingLatencyMs: 10 }),
        comp('worker', 'worker', { processingLatencyMs: 50 }),
      ],
      [conn('e1', 'svc', 'worker', 'asynchronous')],
    )
    const r = simulateWorkload(d, { entryComponentId: 'svc', arrivalRatePerSec: 100 })
    expect(r.components.find((c) => c.componentId === 'worker')!.arrivalRateRps).toBe(100)
    // latency stops at svc (async decouples): 10, not 60
    expect(r.summary.endToEndLatencyMs).toBe(10)
  })
})

describe('simulateWorkload — saturation', () => {
  it('detects overload, nulls latency, limits throughput', () => {
    const d = doc(
      [
        comp('svc', 'service', { capacityRps: 200, processingLatencyMs: 10 }),
        comp('db', 'relational_database', { capacityRps: 100, processingLatencyMs: 5 }),
      ],
      [conn('e1', 'svc', 'db')],
    )
    const r = simulateWorkload(d, { entryComponentId: 'svc', arrivalRatePerSec: 150 })
    const db = r.components.find((c) => c.componentId === 'db')!
    expect(db.utilization).toBeCloseTo(1.5, 10)
    expect(db.status).toBe('overloaded')
    expect(db.responseTimeMs).toBeNull()
    expect(r.summary.saturated).toBe(true)
    expect(r.summary.endToEndLatencyMs).toBeNull()
    // throughput limited by db: 150 * (100/150) = 100
    expect(r.summary.throughputRps).toBeCloseTo(100, 6)
    expect(r.summary.bottleneckIds).toEqual(['db'])
  })
})

describe('simulateWorkload — robustness', () => {
  it('warns on an unknown entry and simulates nothing', () => {
    const d = doc([comp('a', 'service')], [])
    const r = simulateWorkload(d, { entryComponentId: 'ghost', arrivalRatePerSec: 10 })
    expect(r.warnings.map((w) => w.code)).toContain('UNKNOWN_ENTRY')
    expect(r.summary.throughputRps).toBe(0)
  })

  it('warns and ignores dangling connections', () => {
    const d = doc([comp('a', 'service')], [conn('e1', 'a', 'missing')])
    const r = simulateWorkload(d, { entryComponentId: 'a', arrivalRatePerSec: 10 })
    expect(r.warnings.map((w) => w.code)).toContain('DANGLING_CONNECTION')
  })

  it('handles cycles with a warning and a finite result', () => {
    const d = doc(
      [comp('a', 'service', { processingLatencyMs: 5 }), comp('b', 'service', { processingLatencyMs: 5 })],
      [conn('e1', 'a', 'b'), conn('e2', 'b', 'a')],
    )
    const r = simulateWorkload(d, { entryComponentId: 'a', arrivalRatePerSec: 10 })
    expect(r.warnings.map((w) => w.code)).toContain('CYCLE_DETECTED')
    expect(Number.isFinite(r.summary.endToEndLatencyMs!)).toBe(true)
  })

  it('is reproducible: identical inputs → identical results', () => {
    const d = doc(
      [comp('svc', 'service', { capacityRps: 200, processingLatencyMs: 10 }), comp('db', 'cache')],
      [conn('e1', 'svc', 'db')],
    )
    const a = simulateWorkload(d, { entryComponentId: 'svc', arrivalRatePerSec: 120 }, { seed: 7 })
    const b = simulateWorkload(d, { entryComponentId: 'svc', arrivalRatePerSec: 120 }, { seed: 7 })
    expect(a).toEqual(b)
    expect(a.seed).toBe(7)
  })
})

describe('simulateScenario', () => {
  it('uses the scenario workload and echoes its seed', () => {
    const d = doc([comp('a', 'service', { capacityRps: 100, processingLatencyMs: 10 })], [])
    const r = simulateScenario(d, {
      id: 'sc1',
      name: 'peak',
      workload: { entryComponentId: 'a', arrivalRatePerSec: 50 },
      seed: 42,
      faults: [],
      overrides: {},
      metadata: {},
    })
    expect(r.scenarioId).toBe('sc1')
    expect(r.seed).toBe(42)
    expect(r.components[0]!.utilization).toBeCloseTo(0.5, 10)
  })

  it('warns when a scenario has no workload', () => {
    const d = doc([comp('a', 'service')], [])
    const r = simulateScenario(d, {
      id: 'sc2',
      name: 'empty',
      faults: [],
      overrides: {},
      metadata: {},
    })
    expect(r.warnings.map((w) => w.code)).toContain('NO_WORKLOAD')
  })
})
