import { describe, expect, it } from 'vitest'
import { parseAalDocument, type AalDocument } from '@artimus/aal-spec'
import { applyChallengeRules, applyFaults, networkDelays, possibleFixes, simulateStochastic, simulateWorkload, type Fault } from '../src/index'

const zone = (id: string, componentIds: string[], parentId = 'eu') => ({ id, name: id, kind: 'zone', parentId, componentIds })
const region = (id: string, componentIds: string[] = []) => ({ id, name: id, kind: 'region', componentIds })

/** user → api (3 copies, 300/s) → db (1 copy) */
function design(groups: object[], extra: { api?: object; db?: object; network?: object } = {}): AalDocument {
  const parsed = parseAalDocument({
    aalVersion: '1.4', system: { id: 's', name: 'S' },
    components: [
      { id: 'user', type: 'client', name: 'User' },
      { id: 'api', type: 'service', name: 'API', config: { capacityRps: 300, processingLatencyMs: 20, replicas: 3, ...extra.api } },
      { id: 'db', type: 'relational_database', name: 'DB', config: { capacityRps: 2000, processingLatencyMs: 5, replicas: 1, ...extra.db } },
    ],
    connections: [{ id: 'k1', from: 'user', to: 'api' }, { id: 'k2', from: 'api', to: 'db' }],
    groups, ...(extra.network ? { network: extra.network } : {}),
  })
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors))
  return parsed.document
}
const three = [region('eu'), zone('a', ['api', 'db']), zone('b', ['api']), zone('c', ['api'])]
const load = (rate: number) => ({ entryComponentId: 'user', arrivalRatePerSec: rate })
const lose = (targetId: string, window: object = {}): Fault => ({ kind: targetId === 'eu' ? 'region_outage' : 'zone_outage', targetId, ...window }) as Fault
const at = <T extends { componentId: string }>(r: { components: T[] }, id: string) => r.components.find((c) => c.componentId === id)!

describe('losing a zone or region, analytical', () => {
  it('the other copies take the load', () => {
    const doc = design(three)
    const healthy = simulateWorkload(doc, load(150))
    const less = simulateWorkload(doc, load(150), { faults: [lose('b')] })
    expect(at(healthy, 'api').utilization).toBeCloseTo(0.5)
    expect(at(less, 'api')).toMatchObject({ arrivalRateRps: 150, serviceRateRps: 200 })
    expect(simulateWorkload(doc, load(250), { faults: [lose('b')] }).summary.saturated).toBe(true)
  })

  it('a component with all its copies there is gone, and a region takes its zones along', () => {
    const doc = design(three)
    expect(applyFaults(doc, [lose('a')]).components.map((c) => c.id)).toEqual(['user', 'api'])
    expect(applyFaults(doc, [lose('eu')]).components.map((c) => c.id)).toEqual(['user'])
    expect(applyFaults(doc, [lose('nowhere')])).toEqual(doc)
  })

  it('autoscaling replaces the lost copies', () => {
    const r = simulateWorkload(design(three, { api: { autoscaling: {} } }), load(250), { faults: [lose('b')] })
    expect(at(r, 'api').copies!.max).toBe(4)
  })

  it('suggests enough copies to lose the zone', () => {
    const doc = design(three)
    const faults = [lose('b')]
    const fix = possibleFixes(doc, load(250), simulateWorkload(doc, load(250), { faults }), faults)[0]!
    expect(fix.commands[0]).toMatchObject({ op: 'updateComponent', id: 'api', patch: { config: { replicas: 6 } } })
  })
})

describe('delay between places', () => {
  it('counts only calls that leave the zone, and prefers the own region', () => {
    expect(networkDelays(design(three)).get('k2')).toEqual({ zoneChance: 2 / 3, regionChance: 0, zoneMs: 1, regionMs: 60 })
    expect(networkDelays(design(three)).has('k1')).toBe(false)
    const both = [region('eu', ['api', 'db']), region('us', ['api', 'db'])]
    expect(networkDelays(design(both, { db: { replicas: 2 } })).size).toBe(0)
    expect(networkDelays(design(both)).get('k2')!.regionChance).toBeCloseTo(1 / 3)
  })

  it('is added to the answer time in both modes', () => {
    const near = design([region('eu', ['api', 'db'])])
    const far = design([region('eu', ['api']), region('us', ['db'])], { network: { betweenRegionsMs: 100 } })
    const latency = (doc: AalDocument) => simulateWorkload(doc, load(30)).summary.endToEndLatencyMs!
    expect(latency(far) - latency(near)).toBeCloseTo(100)
    const mean = (doc: AalDocument) => simulateStochastic(doc, load(30), { seed: 3 }).summary.latency!.meanMs
    expect(mean(far) - mean(near)).toBeGreaterThan(97)
    expect(mean(far) - mean(near)).toBeLessThan(103)
    // The database itself is not slower.
    expect(at(simulateStochastic(far, load(30), { seed: 3 }), 'db').latency!.meanMs).toBeLessThan(10)
  })
})

describe('losing a zone, stochastic', () => {
  const run = (doc: AalDocument, rate: number, faults: Fault[] = []) => simulateStochastic(doc, load(rate), { seed: 5, durationSeconds: 60, faults })

  it('is slower and busier only while the zone is gone', () => {
    const r = run(design(three), 230, [lose('b', { startSeconds: 20, durationSeconds: 15 })])
    const depth = r.timeSeries.queueDepth['api']!
    expect(Math.max(...depth.slice(0, 19))).toBeLessThan(60)
    expect(depth[34]).toBeGreaterThan(200)
    expect(depth[59]).toBeLessThan(60)
    expect(r.summary.errorRate).toBe(0)
  })

  it('agrees with analytical mode when the zone never comes back', () => {
    const r = run(design(three), 100, [lose('b')])
    expect(at(r, 'api').utilization).toBeGreaterThan(0.45)
    expect(at(r, 'api').utilization).toBeLessThan(0.55)
    expect(at(r, 'api').serviceRateRps).toBeCloseTo(200)
  })

  it('calls fail while every copy is gone, and work again afterwards', () => {
    const r = run(design(three), 50, [lose('a', { startSeconds: 20, durationSeconds: 10 })])
    const errors = r.timeSeries.buckets.map((b) => b.errorRate)
    expect(Math.min(...errors.slice(21, 29))).toBe(1)
    expect(Math.max(...errors.slice(0, 19), ...errors.slice(31))).toBe(0)
  })

  it('autoscaling starts new copies in the zones that are left', () => {
    const doc = design(three, { api: { autoscaling: { minReplicas: 3, startupSeconds: 10 } } })
    const { copies } = run(doc, 150, [lose('b', { startSeconds: 20 })]).timeSeries
    expect(copies!['api']![18]).toBe(3)
    expect(copies!['api']![21]).toBe(2)
    expect(copies!['api']![45]).toBeGreaterThanOrEqual(3)
  })

  it('one autoscaled copy in the lost zone is started again in the other one', () => {
    const doc = design([zone('a', ['api']), zone('b', ['api'])], { api: { replicas: 1, capacityRps: 100, autoscaling: { startupSeconds: 5 } } })
    const r = run(doc, 20, [lose('a', { startSeconds: 20 })])
    expect(r.timeSeries.copies!['api']![22]).toBe(0)
    expect(r.timeSeries.buckets[23]!.errorRate).toBe(1)
    expect(r.timeSeries.buckets[40]!.errorRate).toBe(0)
  })
})

it('challenges are graded without places', () => {
  const graded = applyChallengeRules(design(three, { network: { betweenZonesMs: 50 } }))
  expect(graded.groups).toEqual([])
  expect('network' in graded).toBe(false)
})
