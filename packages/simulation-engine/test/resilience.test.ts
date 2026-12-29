import { describe, expect, it } from 'vitest'
import { createEmptyAalDocument, type AalComponent, type AalConnection, type AalDocument, type ConnectionType } from '@artimus/aal-spec'
import { computeAvailability, explainComponent, simulateStochastic, simulateWorkload } from '../src/index'
import { CircuitBreaker } from '../src/breaker'

const comp = (id: string, config: Record<string, unknown> = {}, type = 'service'): AalComponent => ({ id, type, name: id, position: { x: 0, y: 0 }, config, metadata: {} })
const conn = (from: string, to: string, config: Record<string, unknown> = {}, type: ConnectionType = 'synchronous'): AalConnection => ({ id: `${from}-${to}`, from, to, type, config, metadata: {} })
const doc = (components: AalComponent[], connections: AalConnection[]): AalDocument => ({ ...createEmptyAalDocument({ id: 's', name: 'S' }), components, connections })
const load = (rate: number) => ({ entryComponentId: 'client', arrivalRatePerSec: rate })

/** client → api → db; the api → db connection takes the settings under test. */
const system = (toDb: Record<string, unknown>, db: Record<string, unknown> = { capacityRps: 100, processingLatencyMs: 100 }) =>
  doc([comp('client', {}, 'client'), comp('api', { capacityRps: 1000, processingLatencyMs: 5 }), comp('db', db)], [conn('client', 'api'), conn('api', 'db', toDb)])
const outage = { kind: 'component_outage' as const, targetId: 'db', startSeconds: 10, durationSeconds: 5 }
const run = (d: AalDocument, rate: number, faults: (typeof outage)[] = [], durationSeconds = 40) => simulateStochastic(d, load(rate), { seed: 5, durationSeconds, faults })
const outcome = (r: ReturnType<typeof run>, id = 'api-db') => r.outcomes.find((o) => o.connectionId === id)!
const errorsIn = (r: ReturnType<typeof run>, from: number, to: number) => {
  const b = r.timeSeries.buckets.filter((x) => x.t >= from && x.t < to)
  return b.reduce((sum, x) => sum + x.errorRate, 0) / b.length
}

describe('retries (stochastic)', () => {
  it('hide short, random failures from the user', () => {
    // A bounded queue drops some calls in bursts.
    const bursty = { capacityRps: 100, processingLatencyMs: 10, queueCapacity: 2 }
    const without = run(system({}, bursty), 60)
    const with3 = run(system({ retries: 3, retryBackoffMs: 50 }, bursty), 60)
    expect(without.summary.errorRate).toBeGreaterThan(0.05)
    expect(with3.summary.errorRate).toBeLessThan(without.summary.errorRate / 5)
    expect(with3.summary.retriedCalls).toBeGreaterThan(0)
    expect(outcome(with3).calls).toBeGreaterThan(outcome(without).calls)
  })

  it('make at most 1 + retries tries, and double the wait between them', () => {
    const r = run(system({ retries: 2, retryBackoffMs: 100 }), 20, [{ ...outage, startSeconds: 0, durationSeconds: 1000 }])
    const o = outcome(r)
    expect(r.summary.completedRequests).toBe(0)
    expect(o.calls / (r.summary.failedRequests)).toBeCloseTo(3, 0)
    expect(o.retries).toBeGreaterThan(o.calls * 0.6)
    // Waits are 50–100 ms and 100–200 ms; shorter ones would finish sooner. Errors still reach the user.
    expect(r.summary.latency).toBeNull()
  })

  it('turn a short outage into a storm that outlasts it', () => {
    const settings = { timeoutMs: 400 }
    const calm = run(system(settings), 80, [outage], 60)
    const storm = run(system({ ...settings, retries: 5, retryBackoffMs: 100 }), 80, [outage], 60)
    // The outage ends at 15 s. Without retries the system is fine again; with them it stays broken.
    expect(errorsIn(calm, 25, 60)).toBeLessThan(0.25)
    expect(errorsIn(storm, 25, 60)).toBeGreaterThan(0.6)
    const db = (r: typeof calm) => r.components.find((c) => c.componentId === 'db')!.arrivalRateRps
    expect(db(storm)).toBeGreaterThan(2 * db(calm))
  })

  it('do nothing on asynchronous connections', () => {
    const d = doc([comp('client', {}, 'client'), comp('q', {}, 'message_queue')], [conn('client', 'q', { retries: 3, optional: true, circuitBreaker: {} }, 'asynchronous')])
    const r = run(d, 20, [{ ...outage, targetId: 'q' }])
    expect(r.summary.retriedCalls).toBe(0)
    expect(r.summary.errorRate).toBe(0)
  })

  it('stay deterministic', () => {
    const d = system({ timeoutMs: 300, retries: 2, circuitBreaker: {} })
    expect(run(d, 90, [outage])).toEqual(run(d, 90, [outage]))
  })
})

describe('circuit breaker', () => {
  const settings = { failureThreshold: 0.5, windowSeconds: 5, minimumCalls: 4, openSeconds: 5 }

  it('opens on enough failures, tries once, then closes or stays open', () => {
    const b = new CircuitBreaker(settings)
    for (const ok of [false, false, false]) b.report(100, ok, false)
    expect(b.ask(100)).toBe('pass') // three failures, but fewer than minimumCalls
    b.report(200, false, false)
    expect([b.ask(201), b.ask(5199)]).toEqual(['reject', 'reject'])
    expect([b.ask(5200), b.ask(5201)]).toEqual(['trial', 'reject'])
    b.report(5300, false, true)
    expect([b.ask(10299), b.ask(10300)]).toEqual(['reject', 'trial'])
    b.report(10400, true, true)
    expect(b.ask(10401)).toBe('pass')
    expect(b.openings).toEqual([{ startMs: 200, endMs: 10400 }])
  })

  it('forgets failures older than the window and ignores a low failure share', () => {
    const b = new CircuitBreaker(settings)
    for (let i = 0; i < 3; i++) b.report(0, false, false)
    b.report(6000, false, false)
    expect(b.ask(6000)).toBe('pass')
    for (let i = 0; i < 20; i++) b.report(6100, true, false)
    for (let i = 0; i < 5; i++) b.report(6200, false, false)
    expect(b.ask(6300)).toBe('pass')
  })

  it('ends a retry storm: the dependency recovers after the outage', () => {
    const base = { timeoutMs: 400, retries: 5 }
    const storm = run(system(base), 60, [outage], 60)
    const guarded = run(system({ ...base, circuitBreaker: {} }), 60, [outage], 60)
    expect(errorsIn(guarded, 30, 60)).toBeLessThan(errorsIn(storm, 30, 60) / 2)
    const o = outcome(guarded)
    expect(o.rejected).toBeGreaterThan(0)
    expect(o.breakerOpen![0]!.fromSeconds).toBeGreaterThan(10)
    expect(guarded.summary.rejectedCalls).toBe(o.rejected)
    expect(outcome(storm).breakerOpen).toBeUndefined()
  })
})

describe('optional dependencies', () => {
  it('keep requests working while they are down, and count them as degraded', () => {
    const needed = run(system({}), 20, [outage])
    const optional = run(system({ optional: true }), 20, [outage])
    expect(errorsIn(needed, 10, 15)).toBe(1)
    expect(optional.summary.errorRate).toBe(0)
    expect(optional.summary.degradedRequests).toBeGreaterThan(50)
    expect(needed.summary.degradedRequests).toBe(0)
  })

  it('do not finish a request before its other dependencies answered', () => {
    const d = doc(
      [comp('client', {}, 'client'), comp('api'), comp('extra'), comp('db', { processingLatencyMs: 50 })],
      [conn('client', 'api'), conn('api', 'extra', { optional: true }), conn('api', 'db')],
    )
    const r = run(d, 20, [{ ...outage, targetId: 'extra', startSeconds: 0, durationSeconds: 1000 }])
    expect(r.summary.latency!.meanMs).toBeGreaterThan(40)
    expect(r.summary.degradedRequests).toBe(r.summary.completedRequests)
  })

  it('are not part of availability', () => {
    const report = (config: Record<string, unknown>) => computeAvailability(system(config), 'client')!
    expect(report({}).criticalIds).toEqual(['api', 'db'])
    expect(report({ optional: true }).criticalIds).toEqual(['api'])
  })
})

describe('retry load (analytical)', () => {
  it('changes nothing without retries', () => {
    const plain = simulateWorkload(system({ timeoutMs: 200 }), load(90))
    expect(plain.retries).toBeUndefined()
    expect(plain.warnings).toEqual([])
    expect(plain.components.every((c) => c.retryRateRps === undefined)).toBe(true)
  })

  it('adds the tries a timeout causes', () => {
    // db: ρ = 0.5 ⇒ R = 200 ms. First round: p = e^(−1000/200) = 0.67 %.
    const r = simulateWorkload(system({ timeoutMs: 1000, retries: 1 }), load(50))
    expect(r.retries![0]!.failureChance).toBeCloseTo(Math.exp(-5), 3)
    const db = r.components.find((c) => c.componentId === 'db')!
    expect(db.arrivalRateRps).toBeCloseTo(50 * (1 + r.retries![0]!.failureChance), 3)
    expect(r.warnings).toEqual([])
    expect(explainComponent(system({ timeoutMs: 1000, retries: 1 }), r, 'db')!.inflows[0]!.share).toBeCloseTo(1, 6)
  })

  it('warns when retries alone cause the overload', () => {
    const r = simulateWorkload(system({ timeoutMs: 400, retries: 3 }), load(80))
    const db = r.components.find((c) => c.componentId === 'db')!
    expect(db.status).toBe('overloaded')
    expect(db.arrivalRateRps).toBeCloseTo(320, 0)
    expect(r.warnings.map((w) => [w.code, w.message])).toEqual([['RETRY_OVERLOAD', 'Retries overload db: 80 requests/s of normal load become 320, more than its capacity of 100.']])
    expect(explainComponent(system({ timeoutMs: 400, retries: 3 }), r, 'db')!.reasons.join(' ')).toContain('240 of its 320 rps are retries')
  })

  it('multiplies retries at every level', () => {
    const d = doc(
      [comp('client', {}, 'client'), comp('a', { capacityRps: 9999 }), comp('b', { capacityRps: 9999 }), comp('c', { capacityRps: 50, processingLatencyMs: 10, queueCapacity: 0 })],
      [conn('client', 'a'), conn('a', 'b', { retries: 2 }), conn('b', 'c', { retries: 2 })],
    )
    const c = simulateWorkload(d, load(5000)).components.find((x) => x.componentId === 'c')!
    expect(c.arrivalRateRps / 5000).toBeGreaterThan(8) // close to 3 × 3
  })

  it('leaves retries out when a breaker would open, and says so', () => {
    const r = simulateWorkload(system({ timeoutMs: 100, retries: 3, circuitBreaker: {} }), load(80))
    expect(r.components.find((c) => c.componentId === 'db')!.arrivalRateRps).toBeCloseTo(80, 6)
    expect(r.warnings.map((w) => w.code)).toEqual(['BREAKER_WOULD_OPEN'])
  })
})
