import { describe, expect, it } from 'vitest'
import { createEmptyAalDocument, type AalComponent, type AalConnection, type AalDocument, type ConnectionType } from '@artimus/aal-spec'
import { challengeRuns, gradeChallenge, simulateStochastic, type Challenge } from '../src'

type Config = Record<string, unknown>
const comp = (id: string, type: string, config: Config = {}): AalComponent => ({ id, type, name: id, position: { x: 0, y: 0 }, config, metadata: {} })
const conn = (from: string, to: string, config: Config = {}, type: ConnectionType = 'synchronous'): AalConnection => ({ id: `${from}-${to}`, from, to, type, config, metadata: {} })
const doc = (components: AalComponent[], connections: AalConnection[]): AalDocument => ({ ...createEmptyAalDocument({ id: 's', name: 'S' }), components, connections })

const challenge: Challenge = {
  id: 'test', title: 'Test', brief: '', requestsPerSecond: 500,
  targets: { p99Ms: 250, errorRate: 0.001, availability: 0.9999, monthlyUsd: 700 },
  requirements: [{ label: 'a database', types: ['relational_database'], minShare: 0.1, waits: true }],
}
/** client → api → cache + db: passes as it stands. */
const design = ({ api = {}, db = {}, toDb = {}, toDbType = 'synchronous' as ConnectionType } = {}) =>
  doc(
    [comp('client', 'client'), comp('api', 'service', { capacityRps: 2000, replicas: 2, ...api }), comp('cache', 'cache', { replicas: 2 }), comp('db', 'relational_database', { capacityRps: 1000, replicas: 2, ...db })],
    [conn('client', 'api'), conn('api', 'cache'), conn('api', 'db', { callsPerRequest: 0.2, ...toDb }, toDbType)],
  )
const grade = (d: AalDocument) => gradeChallenge(d, challenge, challengeRuns(d, challenge).map((r) => simulateStochastic(r.doc, r.workload, r.options)))
const failed = (d: AalDocument) => grade(d).checks.filter((c) => !c.passed).map((c) => c.id)

describe('gradeChallenge', () => {
  it('passes a design that meets every target, with the same grade every time', () => {
    expect(failed(design())).toEqual([])
    expect(grade(design())).toEqual(grade(design()))
  })

  it('ignores latency, availability, and prices entered by hand', () => {
    const cheat = { processingLatencyMs: 0, availability: 1, monthlyCostUsd: 0 }
    expect(grade(design({ api: cheat, db: cheat }))).toEqual(grade(design()))
    expect(failed(design({ api: { replicas: 1, availability: 1 } }))).toEqual(['availability'])
  })

  it('treats a cleared capacity as the default, not as unlimited', () => {
    const cleared = design({ api: { capacityRps: undefined } })
    expect(grade(cleared)).toEqual(grade(design()))
  })

  it('needs the required part to be there and to do its share of the work', () => {
    const none = design()
    none.components = none.components.filter((c) => c.id !== 'db')
    none.connections = none.connections.filter((c) => c.to !== 'db')
    expect(failed(none)).toEqual(['requirement-0'])
    expect(failed(design({ toDb: { optional: true } }))).toEqual(['requirement-0'])
    expect(failed(design({ toDbType: 'asynchronous' }))).toEqual(['requirement-0'])
  })

  it('allows a hit rate of 90% and no more', () => {
    expect(failed(design({ toDb: { callsPerRequest: 0.1 } }))).toEqual([])
    expect(failed(design({ toDb: { callsPerRequest: 0.05 } }))).toEqual(['requirement-0', 'hit-rate'])
  })

  it('names the overloaded part and how far it is over', () => {
    const check = grade(design({ db: { capacityRps: 50 } })).checks.find((c) => c.id === 'load')!
    expect(check).toMatchObject({ passed: false, entityIds: ['db'], reason: 'db gets 100 requests/s but handles 50.' })
  })

  it('names what costs most and which part has one copy', () => {
    const checks = grade(design({ api: { replicas: 1, capacityRps: 20000 } })).checks
    expect(checks.find((c) => c.id === 'cost')).toMatchObject({ passed: false, reason: expect.stringContaining('api $720') })
    expect(checks.find((c) => c.id === 'availability')).toMatchObject({ passed: false, reason: 'Only one copy of api. Add replicas.' })
  })

  it('fails with an explanation when there is no Client or an unknown part', () => {
    expect(failed(doc([comp('api', 'service')], []))).toEqual(['client'])
    expect(grade(doc([comp('client', 'client'), comp('api', 'service')], [])).checks).toMatchObject([{ id: 'client', actual: 'not connected' }])
    const odd = design()
    odd.components.push(comp('magic', 'mainframe'))
    expect(failed(odd)).toEqual(['known-types'])
  })
})
