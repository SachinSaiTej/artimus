/** How the arrival rate changes over a stochastic run. The configured rate is the quiet one. */
import type { TrafficPattern } from '@artimus/aal-spec'

export const DEFAULT_PEAK_MULTIPLIER = 3

export interface Traffic {
  steady: boolean
  /** Highest rate as a multiple of the configured one. */
  peak: number
  /** Average over the whole run, same unit. */
  average: number
  /** Multiple at a point of the run, 0 (start) to 1 (end). */
  at: (progress: number) => number
}

/**
 * - `spike`: the middle third of the run is at the peak, from one moment to the next.
 * - `day`: rises from quiet to the peak in the middle of the run and falls again.
 */
export function trafficOf(pattern: TrafficPattern | undefined): Traffic {
  const peak = Math.max(1, pattern?.peakMultiplier ?? DEFAULT_PEAK_MULTIPLIER)
  if (!pattern || pattern.shape === 'steady' || peak === 1) return { steady: true, peak: 1, average: 1, at: () => 1 }
  if (pattern.shape === 'spike') {
    return { steady: false, peak, average: 1 + (peak - 1) / 3, at: (x) => (x >= 1 / 3 && x < 2 / 3 ? peak : 1) }
  }
  return { steady: false, peak, average: 1 + (peak - 1) / 2, at: (x) => 1 + (peak - 1) * Math.sin(Math.PI * x) ** 2 }
}
