import { describe, expect, it } from 'vitest'
import { createEmptyAalDocument, type AalComponent, type AalConnection, type AalDocument, type AalWorkload } from '@artimus/aal-spec'
import {
  applyChallengeRules, autoscalingOf, computeAvailability, estimateCost, explainComponent, needsFix, outcomeOf, possibleFixes, rankFixes, settledCopies,
  simulateStochastic, simulateWorkload, trafficOf, wantedCopies, withFix, type StochasticOptions,
} from '../src/index'

const comp = (id: string, config: Record<string, unknown> = {}, type = 'service'): AalComponent => ({ id, type, name: id, position: { x: 0, y: 0 }, config, metadata: {} })
const conn = (from: string, to: string, config: Record<string, unknown> = {}): AalConnection => ({ id: `${from}-${to}`, from, to, type: 'synchronous', config, metadata: {} })
const design = (components: AalComponent[], connections: AalConnection[], extra: Partial<AalDocument> = {}): AalDocument => ({ ...createEmptyAalDocument({ id: 's', name: 'S' }), components, connections, ...extra })
const at = (rate: number, traffic?: AalWorkload['traffic']): AalWorkload => ({ entryComponentId: 'client', arrivalRatePerSec: rate, ...(traffic ? { traffic } : {}) })
const of = <T extends { componentId: string }>(r: { components: T[] }, id: string) => r.components.find((c) => c.componentId === id)!

const shop = design(
  [comp('client', {}, 'client'), comp('api', { capacityRps: 1000, processingLatencyMs: 5 }), comp('catalog', { capacityRps: 500, processingLatencyMs: 10 }), comp('orders', { capacityRps: 50, processingLatencyMs: 40 })],
  [conn('client', 'api'), conn('api', 'catalog'), conn('api', 'orders')],
)
const typed: AalDocument = {
  ...shop,
  requestTypes: [
    { id: 'view', name: 'View', share: 90, connectionIds: ['client-api', 'api-catalog'] },
    { id: 'order', name: 'Order', share: 10, connectionIds: ['client-api', 'api-orders'] },
  ],
}

describe('request types', () => {
  it('send each share down its own path (analytical)', () => {
    const r = simulateWorkload(typed, at(200))
    expect([of(r, 'api'), of(r, 'catalog'), of(r, 'orders')].map((m) => m.arrivalRateRps)).toEqual([200, 180, 20])
    expect(r.summary.saturated).toBe(false)
    expect(simulateWorkload(shop, at(200)).summary.saturated).toBe(true)
    const [view, order] = r.requestTypes!
    expect(view).toMatchObject({ name: 'View', share: 0.9, entryRateRps: 180 })
    expect(order!.endToEndLatencyMs!).toBeGreaterThan(view!.endToEndLatencyMs!)
    expect(r.summary.endToEndLatencyMs).toBe(order!.endToEndLatencyMs)
  })

  it('an overload only slows the types that go through it', () => {
    const r = simulateWorkload(typed, at(900))
    expect(r.requestTypes![0]!.endToEndLatencyMs).toBeNull() // catalog: 810 of 500
    const fewer = simulateWorkload({ ...typed, requestTypes: [{ ...typed.requestTypes![0]!, share: 50 }, { ...typed.requestTypes![1]!, share: 50 }] }, at(400))
    expect(fewer.requestTypes!.map((t) => t.endToEndLatencyMs === null)).toEqual([false, true])
    expect(fewer.summary.throughputRps).toBeCloseTo(250, 5)
  })

  it('match in stochastic mode, per type, and repeat with the seed', () => {
    const run = () => simulateStochastic(typed, at(200), { seed: 3, durationSeconds: 60 })
    const r = run()
    expect(of(r, 'orders').arrivalRateRps).toBeGreaterThan(17)
    expect(of(r, 'orders').arrivalRateRps).toBeLessThan(23)
    expect(r.requestTypes!.map((t) => t.errorRate)).toEqual([0, 0])
    expect(r.requestTypes![1]!.p95Ms!).toBeGreaterThan(r.requestTypes![0]!.p95Ms!)
    expect(run()).toEqual(r)
    const down = simulateStochastic(typed, at(200), { seed: 3, durationSeconds: 20, faults: [{ kind: 'component_outage', targetId: 'orders' }] })
    expect(down.requestTypes!.map((t) => t.errorRate)).toEqual([0, 1])
  })

  it('a cycle between two types is not a cycle of either', () => {
    const both = design([comp('client', {}, 'client'), comp('a', { capacityRps: 100, processingLatencyMs: 1 }), comp('b', { capacityRps: 100, processingLatencyMs: 1 })], [conn('client', 'a'), conn('client', 'b'), conn('a', 'b'), conn('b', 'a')])
    const split = { ...both, requestTypes: [{ id: '1', name: '1', share: 1, connectionIds: ['client-a', 'a-b'] }, { id: '2', name: '2', share: 1, connectionIds: ['client-b', 'b-a'] }] }
    expect(simulateWorkload(both, at(10)).warnings.map((w) => w.code)).toContain('CYCLE_DETECTED')
    const r = simulateWorkload(split, at(10))
    expect(r.warnings).toEqual([])
    expect([of(r, 'a').arrivalRateRps, of(r, 'b').arrivalRateRps]).toEqual([10, 10])
  })

  it('name a path that starts nowhere, and explain where load comes from', () => {
    const lost = { ...typed, requestTypes: [{ id: 'x', name: 'Lost', share: 1, connectionIds: ['api-orders'] }] }
    expect(simulateWorkload(lost, at(10)).warnings.map((w) => w.code)).toEqual(['REQUEST_TYPE_STOPS_AT_ENTRY'])
    const result = simulateWorkload(typed, at(200))
    expect(explainComponent(typed, result, 'orders')!.inflows).toMatchObject([{ fromId: 'api', rateRps: 20, share: 1 }])
  })

  it('count retries only for the calls that are made', () => {
    const retrying = { ...typed, connections: typed.connections.map((c) => (c.to === 'orders' ? { ...c, config: { timeoutMs: 100, retries: 2 } } : c)) }
    const r = simulateWorkload(retrying, at(200))
    expect(of(r, 'orders').arrivalRateRps).toBeGreaterThan(20)
    expect(of(r, 'orders').arrivalRateRps).toBeLessThan(60)
  })
})

describe('changing traffic', () => {
  const run = (traffic: AalWorkload['traffic'], options: StochasticOptions = {}) => simulateStochastic(shop, at(20, traffic), { seed: 1, durationSeconds: 90, ...options })
  const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length

  it('a spike fills the middle third', () => {
    const rates = run({ shape: 'spike', peakMultiplier: 5 }).timeSeries.buckets.map((b) => b.offeredRps)
    expect(mean(rates.slice(0, 30))).toBeCloseTo(20, -1)
    expect(mean(rates.slice(30, 60))).toBeCloseTo(100, -1.2)
    expect(mean(rates.slice(60))).toBeCloseTo(20, -1)
  })

  it('a day rises to the peak and falls again', () => {
    const rates = run({ shape: 'day', peakMultiplier: 4 }).timeSeries.buckets.map((b) => b.offeredRps)
    expect(mean(rates.slice(40, 50))).toBeGreaterThan(3 * mean(rates.slice(0, 10)))
    expect(mean(rates)).toBeCloseTo(20 * trafficOf({ shape: 'day', peakMultiplier: 4 }).average, -1)
  })

  it('steady is the same as leaving it out', () => expect(run({ shape: 'steady' })).toEqual(run(undefined)))

  it('answers keep coming while requests pile up', () => {
    const busy = run({ shape: 'spike', peakMultiplier: 10 }).timeSeries.buckets.slice(35, 60) // orders: 200 of 50
    expect(mean(busy.map((b) => b.answeredRps))).toBeGreaterThan(40)
    expect(mean(busy.map((b) => b.answeredRps))).toBeLessThan(60)
  })

  it('judges a component by its busiest moment, not its average', () => {
    const r = run({ shape: 'spike', peakMultiplier: 3 }) // orders: 20 → 60 of 50
    expect(of(r, 'orders').utilization!).toBeLessThan(0.98)
    expect(of(r, 'orders').status).toBe('overloaded')
  })
})

describe('autoscaling', () => {
  const scaled = (autoscaling: object, extra = {}) => design([comp('client', {}, 'client'), comp('api', { capacityRps: 100, processingLatencyMs: 20, autoscaling, ...extra })], [conn('client', 'api')])

  it('fills gaps with defaults and needs a capacity', () => {
    expect(autoscalingOf(scaled({}, { replicas: 2 }).components[1]!)).toMatchObject({ min: 2, max: 8, initial: 2, perCopyRps: 50, startupSeconds: 30 })
    expect(autoscalingOf(comp('x', { autoscaling: {} }))).toBeNull()
    expect(autoscalingOf(comp('x', { capacityRps: 10, replicas: 5, autoscaling: { maxReplicas: 3 } }))).toMatchObject({ min: 3, max: 3 })
  })

  it('wants copies by load ÷ target, within its limits', () => {
    const rule = autoscalingOf(scaled({ minReplicas: 1, maxReplicas: 4 }).components[1]!)!
    expect([wantedCopies(rule, 2, 1), wantedCopies(rule, 2, 0.72), wantedCopies(rule, 3, 0.1), wantedCopies(rule, 4, 1)]).toEqual([3, 2, 1, 4])
    expect([settledCopies(rule, 0), settledCopies(rule, 70), settledCopies(rule, 71), settledCopies(rule, 9999)]).toEqual([1, 1, 2, 4])
  })

  it('settles in analytical mode, and cost follows the average traffic', () => {
    const doc = scaled({ maxReplicas: 10 })
    const r = simulateWorkload(doc, at(420))
    expect(of(r, 'api')).toMatchObject({ serviceRateRps: 600, copies: { average: 6 }, status: 'ok' })
    expect(estimateCost(doc, at(420)).monthlyUsd).toBe(2 * 72)
    expect(computeAvailability(scaled({ minReplicas: 2, maxReplicas: 9 }), 'client')!.spofIds).toEqual([])
    expect(explainComponent(doc, r, 'api')!.reasons.join(' ')).toContain('settles at 6 copies')
  })

  it('adds copies after the start time, survives the spike, and removes them again', () => {
    const workload = at(60, { shape: 'spike', peakMultiplier: 4 })
    const options = { seed: 5, durationSeconds: 180 }
    const fixed = simulateStochastic(design([comp('client', {}, 'client'), comp('api', { capacityRps: 100, processingLatencyMs: 20 })], [conn('client', 'api')]), workload, options)
    const auto = simulateStochastic(scaled({ maxReplicas: 6, startupSeconds: 10 }), workload, options)
    const copies = auto.timeSeries.copies!.api!
    expect(copies.slice(0, 60).every((n) => n === 1)).toBe(true)
    expect(copies.findIndex((n) => n > 1)).toBeGreaterThanOrEqual(69)
    expect(Math.max(...copies)).toBeGreaterThanOrEqual(3)
    expect(copies[copies.length - 1]).toBeLessThan(Math.max(...copies))
    expect(auto.summary.latency!.p95Ms).toBeLessThan(fixed.summary.latency!.p95Ms / 2)
    expect(of(auto, 'api').copies!.average).toBeGreaterThan(1)
    expect(of(auto, 'api').utilization!).toBeLessThanOrEqual(1)
  })

  it('never goes above the maximum', () => {
    const r = simulateStochastic(scaled({ maxReplicas: 2, startupSeconds: 0 }), at(1000), { seed: 1, durationSeconds: 60 })
    expect(Math.max(...r.timeSeries.copies!.api!)).toBe(2)
  })
})

describe('challenge rules', () => {
  it('leave out request types and autoscaling, so neither can win a challenge', () => {
    const graded = applyChallengeRules({ ...typed, components: typed.components.map((c) => ({ ...c, config: { ...c.config, autoscaling: { maxReplicas: 99 } } })) })
    expect('requestTypes' in graded).toBe(false)
    expect(graded.components.some((c) => c.config.autoscaling)).toBe(false)
  })
})

describe('suggested fixes', () => {
  const store = design(
    [comp('client', {}, 'client'), comp('api', { capacityRps: 2000, processingLatencyMs: 10 }), comp('db', { capacityRps: 100, processingLatencyMs: 10 }, 'relational_database')],
    [conn('client', 'api'), conn('api', 'db')],
  )
  const suggest = (doc: AalDocument, workload: AalWorkload, options?: StochasticOptions) => {
    const simulate = (d: AalDocument) => (options ? simulateStochastic(d, workload, options) : simulateWorkload(d, workload, {}))
    const result = simulate(doc)
    expect(needsFix(result)).toBe(true)
    const tried = possibleFixes(doc, workload, result, options?.faults).map((fix) => {
      const fixed = withFix(doc, fix)!
      return { fix, doc: fixed, outcome: outcomeOf(fixed, workload, simulate(fixed)) }
    })
    return { before: outcomeOf(doc, workload, result), best: rankFixes(outcomeOf(doc, workload, result), tried), tried }
  }

  it('more copies or a cache for an overloaded database, cheapest first', () => {
    const { before, best } = suggest(store, at(300))
    expect(before.served).toBeCloseTo(1 / 3)
    expect(best.map((t) => t.fix.id).sort()).toEqual(['cache-db', 'copies-db'])
    expect(best.every((t) => t.outcome.served === 1)).toBe(true)
    expect(best[0]!.outcome.monthlyUsd).toBeLessThanOrEqual(best[1]!.outcome.monthlyUsd)
  })

  it('the cache joins the paths that used the database', () => {
    const withTypes = { ...store, requestTypes: [{ id: 'r', name: 'Read', share: 1, connectionIds: ['client-api', 'api-db'] }] }
    const cache = suggest(withTypes, at(300)).best.find((t) => t.fix.id === 'cache-db')!
    expect(cache.doc.requestTypes![0]!.connectionIds).toHaveLength(3)
    expect(cache.outcome.served).toBe(1)
  })

  it('fixes two bottlenecks together when one alone is not enough', () => {
    const two = { ...shop, components: shop.components.map((c) => (c.id === 'client' ? c : { ...c, config: { ...c.config, capacityRps: 100 } })) }
    expect(suggest(two, at(300)).best[0]!.fix.id).toBe('copies-all')
  })

  it('autoscaling for a spike, and carrying on without a failing part', () => {
    const spike = suggest(shop, at(30, { shape: 'spike', peakMultiplier: 5 }), { seed: 1, durationSeconds: 120 })
    expect(spike.tried.map((t) => t.fix.id)).toContain('autoscaling')
    expect(spike.best.length).toBeGreaterThan(0)
    const outage = suggest(shop, at(20), { seed: 1, durationSeconds: 30, faults: [{ kind: 'component_outage', targetId: 'orders', startSeconds: 10 }] })
    expect(outage.best.map((t) => t.fix.id)).toEqual(['optional-api-orders'])
  })

  it('nothing to fix in a healthy design', () => expect(needsFix(simulateWorkload(store, at(20)))).toBe(false))
})
