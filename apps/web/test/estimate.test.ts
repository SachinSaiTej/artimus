import { describe, expect, it } from 'vitest'
import { DEFAULT_ESTIMATE, bytes, compact, estimate } from '@/editor/estimate'

const values = (input = DEFAULT_ESTIMATE) => Object.fromEntries(estimate(input).lines.map((l) => [l.key, l.value]))

describe('estimate', () => {
  it('matches the sums done by hand', () => {
    // 1M users × 20 = 20M a day; ÷ 86,400 = 231.5/s; × 3 = 694.4/s.
    // 10% of 20M are writes of 1 KB = 2 GB a day; × 365 × 5 × 3 = 10.95 TB, shown with three figures.
    expect(values()).toEqual({
      average: '231 / s', peak: '694 / s', reads: '625 / s', writes: '69.4 / s',
      daily: '2 GB', stored: '10.9 TB', bandwidth: '6.94 MB / s', servers: '1',
    })
    expect(estimate(DEFAULT_ESTIMATE).peakRps).toBeCloseTo(694.444, 2)
  })
  it('survives zeros', () => {
    const zero = values({ dailyUsers: 0, requestsPerUser: 0, peakFactor: 0, readPercent: 0, writeKb: 0, responseKb: 0, keepYears: 0, copies: 0, serverRps: 0 })
    expect(zero).toMatchObject({ average: '0 / s', stored: '0 B', servers: '–' })
  })
  it('rounds before it picks the unit', () => {
    expect(compact(999.9)).toBe('1 K')
    expect(compact(0.0231)).toBe('0.0231')
    expect(bytes(1_500_000)).toBe('1.5 MB')
    expect(bytes(5e21)).toBe('5,000 EB')
  })
})
