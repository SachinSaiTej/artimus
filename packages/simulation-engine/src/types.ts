/**
 * Simulation result contract. The engine takes an AAL document + a workload and
 * returns steady-state metrics: per-component load/utilization/latency and a
 * system summary. Everything is derived deterministically, so the same inputs
 * always produce the same result (see `SimulationResult.seed`).
 */

export type ComponentStatus = 'ok' | 'warning' | 'overloaded'

export interface ComponentMetrics {
  componentId: string
  name: string
  type: string
  /** Offered load λ (requests/sec) reaching this component. */
  arrivalRateRps: number
  /** Service rate μ (capacity, requests/sec); null when the component is uncapped. */
  serviceRateRps: number | null
  /** Utilization ρ = λ/μ; null when uncapped. ≥ 1 means overloaded. */
  utilization: number | null
  /** Fixed per-request processing time S (ms). */
  serviceTimeMs: number
  /** Queueing wait Wq (ms); null when overloaded (unbounded). */
  waitTimeMs: number | null
  /** Response time Rc = S + Wq (ms); null when overloaded. */
  responseTimeMs: number | null
  status: ComponentStatus
  /** Analytical mode: how much of the arrival rate is retries. Absent when there are none. */
  retryRateRps?: number
  /** Copies running, for components with autoscaling. One number in analytical mode. */
  copies?: { min: number; max: number; average: number }
}

/** Results for one kind of request. */
export interface RequestTypeMetrics {
  typeId: string
  name: string
  /** Part of all requests, 0–1. */
  share: number
  entryRateRps: number
  throughputRps: number
  /** Analytical: slowest synchronous path. Stochastic: average. null when saturated or nothing succeeded. */
  endToEndLatencyMs: number | null
  /** Stochastic mode only. */
  p95Ms?: number | null
  errorRate?: number
}

export interface SimulationSummary {
  entryComponentId: string
  /** Offered arrival rate at the entry (requests/sec). */
  entryRateRps: number
  /** Achieved throughput (requests/sec) after accounting for bottlenecks. */
  throughputRps: number
  /** End-to-end latency along the slowest synchronous path (ms); null if that path saturates or every request of it fails. */
  endToEndLatencyMs: number | null
  /** True when any component is at or beyond capacity (ρ ≥ 1). */
  saturated: boolean
  /** Most-utilized / overloaded components, worst first. */
  bottleneckIds: string[]
  /** Analytical mode: requests that fail because something they need is down. Absent when there are none. */
  outage?: { failedShare: number; causeIds: string[] }
}

export interface SimulationWarning {
  code: string
  message: string
  entityIds: string[]
}

export interface SimulationResult {
  scenarioId: string
  seed: number
  summary: SimulationSummary
  components: ComponentMetrics[]
  warnings: SimulationWarning[]
  /** Analytical mode: estimated tries per call on connections with retries. */
  retries?: EdgeRetryEstimate[]
  /** One entry per request type; absent when the design has none. */
  requestTypes?: RequestTypeMetrics[]
}

import type { Fault } from './faults'
import type { EdgeRetryEstimate } from './retry-load'

export interface SimulationOptions {
  /** Deterministic seed echoed into the result; reserved for a future stochastic mode. */
  seed?: number
  /** Utilization at/above which a (non-overloaded) component is flagged 'warning'. */
  warningUtilization?: number
  /** Failures to inject before simulating (the document is transformed, then run). */
  faults?: Fault[]
}
