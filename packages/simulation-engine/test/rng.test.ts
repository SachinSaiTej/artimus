import { describe, it, expect } from 'vitest'
import { createRng } from '../src/index'

describe('createRng', () => {
  it('is deterministic for a given seed', () => {
    const a = createRng(123)
    const b = createRng(123)
    const seqA = Array.from({ length: 5 }, () => a())
    const seqB = Array.from({ length: 5 }, () => b())
    expect(seqA).toEqual(seqB)
  })

  it('differs across seeds', () => {
    const a = createRng(1)
    const b = createRng(2)
    expect(a()).not.toBe(b())
  })

  it('produces values in [0, 1)', () => {
    const rng = createRng(999)
    for (let i = 0; i < 1000; i++) {
      const v = rng()
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThan(1)
    }
  })
})
