/**
 * Seeded PRNG (mulberry32) — deterministic and tiny. The Phase-1 analytical model
 * is fully deterministic and does not need randomness, but the engine carries a
 * seed so a future stochastic / discrete-event mode (bursty arrivals, jitter,
 * failure sampling) stays reproducible. Exposed + tested now so the seam exists.
 */
export type Rng = () => number

/** Returns a deterministic generator of floats in [0, 1). */
export function createRng(seed: number): Rng {
  let a = seed >>> 0
  return function next(): number {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
