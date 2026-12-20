import { describe, it, expect } from 'vitest'
import {
  createEmptyAalDocument,
  type AalComponent,
  type AalConnection,
  type AalDocument,
} from '@artimus/aal-spec'
import { computeLoadSweep, computeSaturationRate } from '@/editor/sweep'

function comp(id: string, config: Record<string, unknown> = {}): AalComponent {
  return { id, type: 'service', name: id, position: { x: 0, y: 0 }, config, metadata: {} }
}
function conn(id: string, from: string, to: string): AalConnection {
  return { id, from, to, type: 'synchronous', config: {}, metadata: {} }
}
function doc(components: AalComponent[], connections: AalConnection[] = []): AalDocument {
  return { ...createEmptyAalDocument({ id: 's', name: 'S' }), components, connections }
}

describe('computeSaturationRate', () => {
  it('is the tightest capacity along the load path', () => {
    const d = doc(
      [comp('svc', { capacityRps: 200 }), comp('db', { capacityRps: 100 })],
      [conn('e', 'svc', 'db')],
    )
    expect(computeSaturationRate(d, 'svc')).toBe(100)
  })

  it('accounts for fan-in doubling a downstream load', () => {
    // db is called by svc directly and via worker → load factor 2 at the db.
    const d = doc(
      [comp('svc', { capacityRps: 1000 }), comp('worker', { capacityRps: 1000 }), comp('db', { capacityRps: 100 })],
      [conn('e1', 'svc', 'worker'), conn('e2', 'svc', 'db'), conn('e3', 'worker', 'db')],
    )
    // db load factor = 2 → saturates at 100/2 = 50
    expect(computeSaturationRate(d, 'svc')).toBe(50)
  })

  it('returns null when nothing is capped', () => {
    const d = doc([comp('a'), comp('b')], [conn('e', 'a', 'b')])
    expect(computeSaturationRate(d, 'a')).toBeNull()
  })
})

describe('computeLoadSweep', () => {
  it('produces steps+1 points framed around the saturation knee', () => {
    const d = doc([comp('svc', { capacityRps: 100, processingLatencyMs: 10 })], [])
    const sweep = computeLoadSweep(d, 'svc', { steps: 10 })
    expect(sweep.points).toHaveLength(11)
    expect(sweep.saturationRate).toBe(100)
    expect(sweep.points[0]!.rate).toBe(0)
    // last point is at 1.5× saturation → saturated
    expect(sweep.points[sweep.points.length - 1]!.saturated).toBe(true)
  })

  it('throughput tracks the rate while healthy', () => {
    const d = doc([comp('svc', { capacityRps: 100 })], [])
    const sweep = computeLoadSweep(d, 'svc', { steps: 10 })
    const low = sweep.points[1]! // rate = 15
    expect(low.throughputRps).toBeCloseTo(low.rate, 6)
    expect(low.saturated).toBe(false)
  })

  it('uses the reference rate to frame the axis when never saturating', () => {
    const d = doc([comp('a')], [])
    const sweep = computeLoadSweep(d, 'a', { steps: 4, referenceRate: 500 })
    expect(sweep.saturationRate).toBeNull()
    expect(sweep.points[sweep.points.length - 1]!.rate).toBe(1000) // 2 × referenceRate
  })
})
