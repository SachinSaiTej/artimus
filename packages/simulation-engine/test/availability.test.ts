import { describe, expect, it } from 'vitest'
import { createEmptyAalDocument, type AalComponent, type AalConnection, type AalDocument, type ConnectionType } from '@artimus/aal-spec'
import { computeAvailability } from '../src/index'

const comp = (id: string, type: string, config: Record<string, unknown> = {}): AalComponent => ({
  id, type, name: id, position: { x: 0, y: 0 }, config, metadata: {},
})
const conn = (id: string, from: string, to: string, type: ConnectionType = 'synchronous'): AalConnection => ({
  id, from, to, type, config: {}, metadata: {},
})
const doc = (components: AalComponent[], connections: AalConnection[]): AalDocument => ({
  ...createEmptyAalDocument({ id: 's', name: 'S' }), components, connections,
})

/** client → lb → svc → db ; svc ⇢ queue (async) → worker */
const shop = (svcConfig: Record<string, unknown> = {}) =>
  doc(
    [
      comp('client', 'client'),
      comp('lb', 'load_balancer'),
      comp('svc', 'service', svcConfig),
      comp('db', 'relational_database', { availability: 0.99 }),
      comp('queue', 'message_queue'),
      comp('worker', 'worker'),
    ],
    [conn('1', 'client', 'lb'), conn('2', 'lb', 'svc'), conn('3', 'svc', 'db'), conn('4', 'svc', 'queue', 'asynchronous'), conn('5', 'queue', 'worker')],
  )

describe('computeAvailability', () => {
  it('multiplies effective availability along the synchronous serving path', () => {
    const r = computeAvailability(shop(), 'client')!
    // lb 0.9995 (assumed) × svc 0.999 (assumed) × db 0.99 (configured)
    expect(r.systemAvailability).toBeCloseTo(0.9995 * 0.999 * 0.99, 12)
    expect(r.criticalIds).toEqual(['lb', 'svc', 'db'])
    expect(r.downtimeMinutesPerYear).toBeCloseTo((1 - r.systemAvailability) * 525600, 6)
    expect(r.nines).toBeCloseTo(-Math.log10(1 - r.systemAvailability), 12)
  })

  it('excludes the client, async-decoupled components, and marks assumed defaults', () => {
    const r = computeAvailability(shop(), 'client')!
    const byId = new Map(r.components.map((c) => [c.componentId, c]))
    expect(byId.get('client')!.critical).toBe(false)
    expect(byId.get('queue')!.critical).toBe(false)
    expect(byId.get('worker')!.critical).toBe(false)
    expect(byId.get('svc')!.assumed).toBe(true)
    expect(byId.get('db')!.assumed).toBe(false)
  })

  it('flags single-replica critical components as SPOFs and finds the weakest link', () => {
    const r = computeAvailability(shop(), 'client')!
    expect(r.spofIds).toEqual(['lb', 'svc', 'db'])
    expect(r.weakestId).toBe('db')
  })

  it('replicas raise effective availability: 1 − (1 − A)^r, and clear the SPOF', () => {
    const r = computeAvailability(shop({ replicas: 3 }), 'client')!
    const svc = r.components.find((c) => c.componentId === 'svc')!
    expect(svc.effective).toBeCloseTo(1 - 0.001 ** 3, 15)
    expect(svc.spof).toBe(false)
    expect(r.spofIds).toEqual(['lb', 'db'])
    expect(r.systemAvailability).toBeGreaterThan(computeAvailability(shop(), 'client')!.systemAvailability)
  })

  it('returns null for an unknown entry; a single perfect component has infinite nines', () => {
    expect(computeAvailability(shop(), 'ghost')).toBeNull()
    const r = computeAvailability(doc([comp('a', 'service', { availability: 1 })], []), 'a')!
    expect(r.systemAvailability).toBe(1)
    expect(r.nines).toBe(Infinity)
  })
})
