import { describe, expect, it } from 'vitest'
import { createEmptyAalDocument, type AalComponent, type AalConnection, type AalDocument } from '@artimus/aal-spec'
import { METRIC_DEFINITIONS, METRIC_KEYS, MODEL_ASSUMPTIONS, explainComponent, simulateWorkload } from '../src/index'

const comp = (id: string, config: Record<string, unknown> = {}): AalComponent => ({
  id, type: 'service', name: id.toUpperCase(), position: { x: 0, y: 0 }, config, metadata: {},
})
const conn = (id: string, from: string, to: string, config: Record<string, unknown> = {}): AalConnection => ({
  id, from, to, type: 'synchronous', config, metadata: {},
})
const doc = (components: AalComponent[], connections: AalConnection[]): AalDocument => ({
  ...createEmptyAalDocument({ id: 's', name: 'S' }), components, connections,
})

/** entry → a, entry → b (×3 calls), a → db, b → db */
const fanIn = () =>
  doc(
    [comp('entry'), comp('a'), comp('b'), comp('db', { capacityRps: 500, processingLatencyMs: 10 })],
    [conn('e-a', 'entry', 'a'), conn('e-b', 'entry', 'b', { callsPerRequest: 3 }), conn('a-db', 'a', 'db'), conn('b-db', 'b', 'db')],
  )

describe('metric definitions & assumptions', () => {
  it('define every metric key with unit + formula', () => {
    for (const key of METRIC_KEYS) {
      const def = METRIC_DEFINITIONS[key]
      expect(def.label && def.unit && def.formula && def.description).toBeTruthy()
    }
    expect(MODEL_ASSUMPTIONS.length).toBeGreaterThan(3)
  })
})

describe('explainComponent', () => {
  it('attributes fan-in load to callers with shares, largest first', () => {
    const d = fanIn()
    const r = simulateWorkload(d, { entryComponentId: 'entry', arrivalRatePerSec: 100 })
    const ev = explainComponent(d, r, 'db')!
    expect(ev.inflows.map((i) => [i.fromId, i.rateRps])).toEqual([['b', 300], ['a', 100]])
    expect(ev.inflows[0]!.share).toBeCloseTo(0.75, 10)
    expect(ev.reasons[0]).toMatch(/Fan-in: load from 2 callers sums to 400 rps \(largest: B, 75%\)/)
  })

  it('substitutes numbers into the model formulas', () => {
    const d = fanIn()
    const r = simulateWorkload(d, { entryComponentId: 'entry', arrivalRatePerSec: 100 })
    const ev = explainComponent(d, r, 'db')!
    expect(ev.calculations.map((c) => c.expression)).toEqual([
      'ρ = λ / μ = 400 / 500 = 0.8',
      'Rc = S / (1 − ρ) = 10 / (1 − 0.8) = 50 ms',
      'Wq = Rc − S = 50 − 10 = 40 ms',
    ])
    expect(ev.status).toBe('warning')
    expect(ev.reasons.join(' ')).toMatch(/Running hot: ρ 0.8 ≥ 0.8 .* 5×/)
    expect(ev.reasons.join(' ')).toMatch(/tightest bottleneck/)
  })

  it('explains overload with the fix', () => {
    const d = fanIn()
    const r = simulateWorkload(d, { entryComponentId: 'entry', arrivalRatePerSec: 200 })
    const ev = explainComponent(d, r, 'db')!
    expect(ev.status).toBe('overloaded')
    expect(ev.calculations[1]!.expression).toMatch(/unbounded/)
    expect(ev.reasons.join(' ')).toMatch(/raise capacityRps above 800/)
  })

  it('handles the entry, uncapped components, and unreachable ones', () => {
    const d = doc([...fanIn().components, comp('orphan')], fanIn().connections)
    const r = simulateWorkload(d, { entryComponentId: 'entry', arrivalRatePerSec: 100 })
    expect(explainComponent(d, r, 'entry')!.isEntry).toBe(true)
    expect(explainComponent(d, r, 'entry')!.reasons[0]).toMatch(/Traffic enters here at 100 rps/)
    expect(explainComponent(d, r, 'a')!.reasons.join(' ')).toMatch(/infinitely scalable/)
    expect(explainComponent(d, r, 'orphan')!.reasons[0]).toMatch(/Receives no load/)
    expect(explainComponent(d, r, 'ghost')).toBeNull()
  })

  it('uses the degraded document when faults are passed', () => {
    const d = fanIn()
    const faults = [{ kind: 'connection_outage' as const, targetId: 'e-b' }]
    const r = simulateWorkload(d, { entryComponentId: 'entry', arrivalRatePerSec: 100 }, { faults })
    const ev = explainComponent(d, r, 'db', { faults })!
    expect(ev.inflows.map((i) => i.fromId)).toEqual(['a'])
    expect(ev.calculations[0]!.expression).toBe('ρ = λ / μ = 100 / 500 = 0.2')
  })
})
