import { describe, expect, it } from 'vitest'
import { parseAalDocument, type AalDocument } from '@artimus/aal-spec'
import { applyChallengeRules, applyFaults, componentCost, networkDelays, recoveryOf, simulateStochastic, simulateWorkload, type Fault } from '../src/index'

const region = (id: string, componentIds: string[] = []) => ({ id, name: id.toUpperCase(), kind: 'region', componentIds })
const standby = { regionId: 'us', switchSeconds: 20, lagSeconds: 3 }

/** user → api → db, both in "eu", with standby copies in "us". */
function design(extra: { api?: object; db?: object; groups?: object[] } = {}): AalDocument {
  const parsed = parseAalDocument({
    aalVersion: '1.5', system: { id: 's', name: 'S' },
    components: [
      { id: 'user', type: 'client', name: 'User' },
      { id: 'api', type: 'service', name: 'API', config: { capacityRps: 200, processingLatencyMs: 10, replicas: 2, standby, ...extra.api } },
      { id: 'db', type: 'relational_database', name: 'DB', config: { capacityRps: 500, processingLatencyMs: 5, standby, ...extra.db } },
    ],
    connections: [{ id: 'k1', from: 'user', to: 'api' }, { id: 'k2', from: 'api', to: 'db' }],
    groups: extra.groups ?? [region('eu', ['api', 'db']), region('us')],
  })
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors))
  return parsed.document
}
const load = { entryComponentId: 'user', arrivalRatePerSec: 50 }
const lose = (targetId: string, window: object = {}): Fault => ({ kind: 'region_outage', targetId, ...window }) as Fault

describe('standby copies', () => {
  it('take over with full capacity when the region is lost', () => {
    const after = applyFaults(design(), [lose('eu')])
    expect(after.components.map((c) => [c.id, c.config.capacityRps])).toEqual([['user', undefined], ['api', 200], ['db', 500]])
    expect(after.groups).toMatchObject([{ id: 'us', componentIds: ['api', 'db'] }])
    expect(simulateWorkload(design(), load, { faults: [lose('eu')] }).summary.throughputRps).toBeCloseTo(50)
  })

  it('a component that moves alone is further from the others', () => {
    const doc = design({ api: { standby: undefined }, groups: [region('eu', ['db']), region('us', ['api'])] })
    expect(networkDelays(doc).get('k2')).toMatchObject({ regionChance: 1 })
    const near = applyFaults(doc, [lose('eu')])
    expect(networkDelays(near).size).toBe(0)
  })

  it('say how long it takes and what is lost', () => {
    expect(recoveryOf(design(), [lose('eu')])).toEqual([
      { componentId: 'api', name: 'API', standby: { regionId: 'us', regionName: 'US', switchSeconds: 20 }, lostDataSeconds: null },
      { componentId: 'db', name: 'DB', standby: { regionId: 'us', regionName: 'US', switchSeconds: 20 }, lostDataSeconds: 3 },
    ])
    expect(recoveryOf(design(), [lose('eu'), lose('us')]).map((r) => r.standby)).toEqual([null, null])
    expect(recoveryOf(design({ db: { standby: undefined } }), [lose('eu')])[1]).toMatchObject({ standby: null, lostDataSeconds: null })
    expect(recoveryOf(design({ db: { standby: { regionId: 'us' } } }), [lose('eu')])[1]).toMatchObject({ standby: { switchSeconds: 60 }, lostDataSeconds: 5 })
    expect(recoveryOf(design(), [lose('us')])).toEqual([])
    expect(recoveryOf(design(), [{ kind: 'component_outage', targetId: 'db' }])).toEqual([])
  })

  it('in Stochastic mode, requests fail only while it switches', () => {
    const run = (doc: AalDocument, seconds?: number) =>
      simulateStochastic(doc, load, { durationSeconds: 100, seed: 7, faults: [lose('eu', { startSeconds: 20, ...(seconds ? { durationSeconds: seconds } : {}) })] })
    const failed = (r: ReturnType<typeof run>) => r.summary.errorRate
    expect(failed(run(design()))).toBeGreaterThan(0.19)
    expect(failed(run(design()))).toBeLessThan(0.25)
    // The region returns after the switch: nothing is interrupted again.
    expect(failed(run(design(), 40))).toBeCloseTo(failed(run(design())), 2)
    // It returns before the switch is over: the copies at home carry on.
    expect(failed(run(design(), 10))).toBeLessThan(0.14)
    expect(failed(run(design({ api: { standby: undefined } })))).toBeGreaterThan(0.75)
    expect(failed(run(design({ api: { autoscaling: {} } })))).toBeLessThan(0.25)
  })

  it('cost as much again, and challenges leave them out', () => {
    const cost = (doc: AalDocument) => componentCost(doc.components[2]!, 10).monthlyUsd!
    expect(cost(design())).toBeCloseTo(2 * cost(design({ db: { standby: undefined } })))
    expect(applyChallengeRules(design()).components[2]!.config).not.toHaveProperty('standby')
  })
})
