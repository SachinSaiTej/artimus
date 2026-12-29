import { COMPONENT_CATALOGUE, aalDocumentSchema, type AalDocument } from '@artimus/aal-spec'
import { describe, expect, it } from 'vitest'
import { estimateCost, PRICE_TABLE } from '../src'

type Config = Record<string, unknown>
const design = (type: string, config: Config = {}): AalDocument =>
  aalDocumentSchema.parse({
    aalVersion: '1.2',
    system: { id: 's', name: 'S' },
    components: [{ id: 'users', type: 'client', name: 'Users' }, { id: 'x', type, name: 'X', config }],
    connections: [{ id: 'k', from: 'users', to: 'x' }],
  }) as AalDocument
const cost = (type: string, config: Config = {}, rps = 300) =>
  estimateCost(design(type, config), { entryComponentId: 'users', arrivalRatePerSec: rps })

describe('estimateCost', () => {
  it('charges for the larger of replicas and the instances its capacity needs', () => {
    const at = (config: Config) => cost('service', config).components[0]
    expect(at({ capacityRps: 2000 })).toMatchObject({ instances: 1, monthlyUsd: 72 })
    expect(at({ capacityRps: 5000 })).toMatchObject({ instances: 3, monthlyUsd: 216 })
    expect(at({ capacityRps: 2000, replicas: 4 })).toMatchObject({ instances: 4, monthlyUsd: 288 })
    expect(at({ capacityRps: 20000, replicas: 4 })).toMatchObject({ instances: 10 })
    expect(at({})).toMatchObject({ instances: 1 })
  })

  it('charges request-priced types by a third of the simulated rate, all month', () => {
    // 300 rps peak → 100 rps average → 262.8 million requests a month at $1 per million.
    expect(cost('cdn').monthlyUsd).toBeCloseTo(262.8, 6)
    expect(cost('cdn', {}, 600).monthlyUsd).toBeCloseTo(525.6, 6)
    expect(cost('cdn', { capacityRps: 1e6, replicas: 5 }).monthlyUsd).toBeCloseTo(262.8, 6)
  })

  it('charges serverless functions more when they run longer', () => {
    expect(cost('serverless_function', { processingLatencyMs: 300 }).monthlyUsd).toBeGreaterThan(
      cost('serverless_function', { processingLatencyMs: 30 }).monthlyUsd * 4,
    )
  })

  it('does not add load balancers for capacity, because they grow by themselves', () => {
    expect(cost('load_balancer', { capacityRps: 200000 }).components[0]?.instances).toBe(1)
  })

  it('uses an entered price as it is, including zero', () => {
    expect(cost('service', { monthlyCostUsd: 40, replicas: 9 })).toMatchObject({ monthlyUsd: 40, components: [{ basis: 'entered' }] })
    expect(cost('service', { monthlyCostUsd: 0 }).monthlyUsd).toBe(0)
  })

  it('lists types it has no price for instead of counting them as free', () => {
    expect(cost('mainframe')).toMatchObject({ monthlyUsd: 0, unpricedIds: ['x'], components: [{ monthlyUsd: null }] })
    expect(cost('constructor').unpricedIds).toEqual(['x'])
  })

  it('has a price for every catalogue type that is not a user or a grouping box', () => {
    const billable = COMPONENT_CATALOGUE.filter((d) => !['source', 'group'].includes(d.simulationBehavior)).map((d) => d.type)
    expect(Object.keys(PRICE_TABLE).sort()).toEqual(billable.sort())
  })
})
