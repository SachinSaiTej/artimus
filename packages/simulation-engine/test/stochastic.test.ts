import { describe, it, expect } from 'vitest'
import {
  createEmptyAalDocument,
  type AalComponent,
  type AalConnection,
  type AalDocument,
  type ConnectionType,
} from '@artimus/aal-spec'
import { EventQueue, percentile, simulateStochastic, simulateWorkload } from '../src/index'

function comp(id: string, config: Record<string, unknown> = {}, type = 'service'): AalComponent {
  return { id, type, name: id, position: { x: 0, y: 0 }, config, metadata: {} }
}
function conn(
  from: string,
  to: string,
  type: ConnectionType = 'synchronous',
  config: Record<string, unknown> = {},
): AalConnection {
  return { id: `${from}-${to}`, from, to, type, config, metadata: {} }
}
function doc(components: AalComponent[], connections: AalConnection[]): AalDocument {
  return { ...createEmptyAalDocument({ id: 's', name: 'S' }), components, connections }
}

/** client → a → b → c, each a single-worker station (capacity × S = 1). */
const chain = doc(
  [
    comp('client', {}, 'client'),
    comp('a', { capacityRps: 100, processingLatencyMs: 10 }),
    comp('b', { capacityRps: 200, processingLatencyMs: 5 }),
    comp('c', { capacityRps: 50, processingLatencyMs: 20 }),
  ],
  [conn('client', 'a'), conn('a', 'b'), conn('b', 'c')],
)
const workload = (rate: number, entry = 'client') => ({ entryComponentId: entry, arrivalRatePerSec: rate })

describe('EventQueue', () => {
  it('pops by time, then by insertion order', () => {
    const q = new EventQueue<{ time: number; seq: number; tag: string }>()
    const items = [
      { time: 5, seq: 0, tag: 'c' },
      { time: 1, seq: 1, tag: 'a' },
      { time: 5, seq: 2, tag: 'd' },
      { time: 3, seq: 3, tag: 'b' },
    ]
    for (const item of items) q.push(item)
    expect([q.pop(), q.pop(), q.pop(), q.pop(), q.pop()].map((e) => e?.tag)).toEqual(['a', 'b', 'c', 'd', undefined])
  })
})

describe('percentile', () => {
  it('uses the nearest-rank method', () => {
    const sorted = Array.from({ length: 100 }, (_, i) => i + 1)
    expect(percentile(sorted, 50)).toBe(50)
    expect(percentile(sorted, 99)).toBe(99)
    expect(percentile(sorted, 100)).toBe(100)
    expect(percentile([], 50)).toBe(0)
  })
})

describe('simulateStochastic', () => {
  it('is deterministic for a seed and varies across seeds', () => {
    const one = simulateStochastic(chain, workload(20), { seed: 7, durationSeconds: 20 })
    const two = simulateStochastic(chain, workload(20), { seed: 7, durationSeconds: 20 })
    const other = simulateStochastic(chain, workload(20), { seed: 8, durationSeconds: 20 })
    expect(two).toEqual(one)
    expect(other.summary.latency?.p95Ms).not.toBe(one.summary.latency?.p95Ms)
  })

  it('agrees with the analytical engine on an uncongested M/M/1 chain', () => {
    // With one worker per station and exponential service, both models are M/M/1.
    const analytical = simulateWorkload(chain, workload(20))
    const stochastic = simulateStochastic(chain, workload(20), { seed: 1, durationSeconds: 600 })
    expect(stochastic.summary.throughputRps).toBeCloseTo(analytical.summary.throughputRps, -0.5) // ±~1.6 rps
    expect(stochastic.summary.endToEndLatencyMs! / analytical.summary.endToEndLatencyMs!).toBeGreaterThan(0.93)
    expect(stochastic.summary.endToEndLatencyMs! / analytical.summary.endToEndLatencyMs!).toBeLessThan(1.07)
    for (const id of ['a', 'b', 'c']) {
      const s = stochastic.components.find((c) => c.componentId === id)!
      const a = analytical.components.find((c) => c.componentId === id)!
      expect(Math.abs(s.utilization! - a.utilization!)).toBeLessThan(0.03)
    }
    expect(stochastic.summary.errorRate).toBe(0)
  })

  it('reports tail latency above the median', () => {
    const r = simulateStochastic(chain, workload(30), { seed: 3, durationSeconds: 60 })
    const l = r.summary.latency!
    expect(l.p50Ms).toBeLessThan(l.p95Ms)
    expect(l.p95Ms).toBeLessThanOrEqual(l.p99Ms)
    expect(l.p99Ms).toBeLessThanOrEqual(l.maxMs)
  })

  it('uses c = round(capacity × S) workers and keeps total capacity', () => {
    const d = doc([comp('client', {}, 'client'), comp('pool', { capacityRps: 1000, processingLatencyMs: 50 })], [conn('client', 'pool')])
    const r = simulateStochastic(d, workload(600), { seed: 2, durationSeconds: 30 })
    const pool = r.components.find((c) => c.componentId === 'pool')!
    expect(pool.workers).toBe(50)
    expect(pool.utilization).toBeGreaterThan(0.57)
    expect(pool.utilization).toBeLessThan(0.63)
  })

  it('keeps total capacity exact when capacity × S is not a whole number of workers', () => {
    // c = round(30 × 0.05) = 2 workers, so each must serve at 15 rps (mean 66.7 ms), not 20.
    const d = doc([comp('client', {}, 'client'), comp('svc', { capacityRps: 30, processingLatencyMs: 50 })], [conn('client', 'svc')])
    const r = simulateStochastic(d, workload(20), { seed: 14, durationSeconds: 300 })
    const svc = r.components.find((c) => c.componentId === 'svc')!
    expect(svc.workers).toBe(2)
    expect(svc.utilization).toBeGreaterThan(0.62)
    expect(svc.utilization).toBeLessThan(0.71)
  })

  it('drops requests when a bounded queue overflows', () => {
    const d = doc(
      [comp('client', {}, 'client'), comp('svc', { capacityRps: 100, processingLatencyMs: 10, queueCapacity: 20 })],
      [conn('client', 'svc')],
    )
    const r = simulateStochastic(d, workload(150), { seed: 4, durationSeconds: 30 })
    const svc = r.components.find((c) => c.componentId === 'svc')!
    expect(svc.dropped).toBeGreaterThan(0)
    expect(svc.maxQueueDepth).toBeLessThanOrEqual(20)
    expect(svc.status).toBe('overloaded')
    expect(r.summary.errorRate).toBeGreaterThan(0.2)
    expect(r.summary.latency!.maxMs).toBeLessThan(1000) // bounded queue ⇒ bounded wait
  })

  it('fails callers whose synchronous dependency exceeds the connection timeout', () => {
    const d = doc(
      [comp('client', {}, 'client'), comp('api', { capacityRps: 1000, processingLatencyMs: 1 }), comp('slow', { processingLatencyMs: 200 })],
      [conn('client', 'api'), conn('api', 'slow', 'synchronous', { timeoutMs: 100 })],
    )
    const r = simulateStochastic(d, workload(50), { seed: 5, durationSeconds: 30 })
    expect(r.summary.timedOutCalls).toBeGreaterThan(0)
    // P(exp(mean 200) > 100) = e^-0.5 ≈ 0.61
    expect(r.summary.errorRate).toBeGreaterThan(0.55)
    expect(r.summary.errorRate).toBeLessThan(0.67)
    expect(r.summary.latency!.maxMs).toBeLessThan(110)
  })

  it('keeps asynchronous work off the end-to-end latency', () => {
    const d = doc(
      [comp('client', {}, 'client'), comp('api', { capacityRps: 1000, processingLatencyMs: 2 }), comp('worker', { processingLatencyMs: 500 })],
      [conn('client', 'api'), conn('api', 'worker', 'asynchronous')],
    )
    const r = simulateStochastic(d, workload(50), { seed: 6, durationSeconds: 30 })
    expect(r.summary.latency!.p99Ms).toBeLessThan(50)
    expect(r.components.find((c) => c.componentId === 'worker')!.completedRps).toBeGreaterThan(40)
  })

  it('samples fractional callsPerRequest', () => {
    const d = doc(
      [comp('client', {}, 'client'), comp('api', { processingLatencyMs: 1 }), comp('db', { processingLatencyMs: 1 })],
      [conn('client', 'api'), conn('api', 'db', 'synchronous', { callsPerRequest: 0.25 })],
    )
    const r = simulateStochastic(d, workload(200), { seed: 9, durationSeconds: 60 })
    const db = r.components.find((c) => c.componentId === 'db')!
    expect(db.arrivalRateRps / 200).toBeGreaterThan(0.23)
    expect(db.arrivalRateRps / 200).toBeLessThan(0.27)
  })

  it('shows an outage window and the recovery after it in the time series', () => {
    const r = simulateStochastic(chain, workload(20), {
      seed: 10,
      durationSeconds: 60,
      faults: [{ kind: 'component_outage', targetId: 'b', startSeconds: 20, durationSeconds: 10 }],
    })
    const at = (t: number) => r.timeSeries.buckets.find((b) => b.t === t)!
    expect(at(10).errorRate).toBe(0)
    expect(at(25).errorRate).toBe(1)
    expect(at(25).throughputRps).toBe(0)
    expect(at(45).errorRate).toBe(0)
    expect(at(45).throughputRps).toBeGreaterThan(5)
    expect(r.timeSeries.buckets).toHaveLength(60)
  })

  it('treats faults without a window as active for the whole run', () => {
    const r = simulateStochastic(chain, workload(20), {
      seed: 11,
      durationSeconds: 20,
      faults: [{ kind: 'connection_outage', targetId: 'a-b' }],
    })
    expect(r.summary.errorRate).toBe(1)
    expect(r.summary.latency).toBeNull()
  })

  it('slows service under capacity degradation', () => {
    const healthy = simulateStochastic(chain, workload(20), { seed: 12, durationSeconds: 60 })
    const degraded = simulateStochastic(chain, workload(20), {
      seed: 12,
      durationSeconds: 60,
      faults: [{ kind: 'capacity_degradation', targetId: 'c', remainingFraction: 0.5 }],
    })
    const util = (r: typeof healthy) => r.components.find((c) => c.componentId === 'c')!.utilization!
    expect(util(degraded)).toBeGreaterThan(util(healthy) * 1.7)
    expect(degraded.summary.latency!.meanMs).toBeGreaterThan(healthy.summary.latency!.meanMs)
  })

  it('grows the queue without bound when overloaded and unbounded', () => {
    const r = simulateStochastic(chain, workload(80), { seed: 13, durationSeconds: 30 })
    const c = r.components.find((x) => x.componentId === 'c')!
    expect(c.status).toBe('overloaded')
    const depth = r.timeSeries.queueDepth.c!
    expect(depth[depth.length - 1]!).toBeGreaterThan(depth[5]!)
    expect(r.summary.saturated).toBe(true)
  })

  it('shortens the run to fit the event budget and says so', () => {
    const r = simulateStochastic(chain, workload(20), { seed: 1, durationSeconds: 600, maxEvents: 20_000 })
    expect(r.simulatedSeconds).toBeLessThan(600)
    expect(r.simulatedSeconds).toBeGreaterThanOrEqual(5)
    expect(r.warnings.map((w) => w.code)).toContain('STOCHASTIC_SHORTENED')
  })

  it('warns about an unknown entry without throwing', () => {
    const r = simulateStochastic(chain, workload(10, 'nope'), { durationSeconds: 5 })
    expect(r.warnings.map((w) => w.code)).toContain('UNKNOWN_ENTRY')
    expect(r.summary.offeredRequests).toBe(0)
  })
})
