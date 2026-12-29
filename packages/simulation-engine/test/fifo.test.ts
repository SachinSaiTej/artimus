import { describe, expect, it } from 'vitest'
import { Fifo } from '../src/fifo'

describe('Fifo', () => {
  it('returns items in order while growing, shrinking, and emptying', () => {
    const queue = new Fifo<number>()
    const expected: number[] = []
    let next = 0
    for (let round = 0; round < 40; round++) {
      for (let i = 0; i < 500; i++) { queue.push(next); expected.push(next++) }
      for (let i = 0; i < (round % 3 === 0 ? 100 : 700); i++) expect(queue.shift()).toBe(expected.shift())
      expect(queue.length).toBe(expected.length)
    }
    while (expected.length) expect(queue.shift()).toBe(expected.shift())
    expect(queue.shift()).toBeUndefined()
    expect(queue.length).toBe(0)
  })
})
