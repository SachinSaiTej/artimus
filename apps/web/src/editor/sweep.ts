/**
 * Load sweep — the analytical model's answer to "time-series": instead of time,
 * we vary the arrival rate and record throughput + latency at each step, which
 * reveals the saturation knee. Pure (just repeated engine runs) so it is testable
 * and the chart stays a dumb renderer.
 */
import { simulateWorkload } from '@artimus/simulation-engine'
import type { AalDocument } from '@artimus/aal-spec'

export interface SweepPoint {
  rate: number
  throughputRps: number
  endToEndLatencyMs: number | null
  saturated: boolean
}

export interface LoadSweep {
  points: SweepPoint[]
  /** Arrival rate at which the first component reaches capacity (ρ = 1), or null. */
  saturationRate: number | null
}

export interface SweepOptions {
  steps?: number
  maxRate?: number
  /** Used to frame the x-axis when the system never saturates. */
  referenceRate?: number
}

/**
 * The entry rate at which some capped component first hits ρ = 1. Derived from a
 * single unit-rate run: at rate 1, each component's arrival rate IS its load
 * factor, so saturation rate = min(capacity / loadFactor).
 */
export function computeSaturationRate(doc: AalDocument, entryId: string): number | null {
  const unit = simulateWorkload(doc, { entryComponentId: entryId, arrivalRatePerSec: 1 })
  let min = Infinity
  for (const c of unit.components) {
    if (c.serviceRateRps !== null && c.arrivalRateRps > 0) {
      min = Math.min(min, c.serviceRateRps / c.arrivalRateRps)
    }
  }
  return min === Infinity ? null : min
}

export function computeLoadSweep(
  doc: AalDocument,
  entryId: string,
  options: SweepOptions = {},
): LoadSweep {
  const steps = options.steps ?? 24
  const saturationRate = computeSaturationRate(doc, entryId)
  const maxRate =
    options.maxRate ??
    (saturationRate !== null ? saturationRate * 1.5 : (options.referenceRate ?? 1000) * 2)

  const points: SweepPoint[] = []
  for (let i = 0; i <= steps; i++) {
    const rate = (maxRate * i) / steps
    const result = simulateWorkload(doc, { entryComponentId: entryId, arrivalRatePerSec: rate })
    points.push({
      rate,
      throughputRps: result.summary.throughputRps,
      endToEndLatencyMs: result.summary.endToEndLatencyMs,
      saturated: result.summary.saturated,
    })
  }
  return { points, saturationRate }
}
