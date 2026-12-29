/**
 * AAL v1 TypeScript contract. This is the canonical shape consumers program
 * against; the Zod schema (`schema.ts`) validates `unknown` into it. Open
 * `[key: string]: unknown` maps + optional fields keep documents forward-compatible.
 */
import type { AalVersion } from './version'
import type { ConnectionType } from './catalogue'

export interface Position {
  x: number
  y: number
}

export interface ComponentConfig {
  /** Max requests/sec this component can serve before saturating. */
  capacityRps?: number
  /** Fixed per-request processing time, milliseconds. */
  processingLatencyMs?: number
  /** AAL 1.1 — redundant instances; affects availability only (capacityRps is the total). */
  replicas?: number
  /** AAL 1.1 — single-instance availability 0–1; defaults per catalogue type. */
  availability?: number
  /** AAL 1.1 — max queued requests in stochastic mode; unset = unbounded. */
  queueCapacity?: number
  /** AAL 1.2 — replaces the built-in price estimate for the whole component. */
  monthlyCostUsd?: number
  [key: string]: unknown
}

export interface AalComponent {
  id: string
  /** Vendor-neutral type id (see catalogue). Unknown types are allowed (degrade). */
  type: string
  name: string
  position: Position
  config: ComponentConfig
  metadata: Record<string, unknown>
}

/** AAL 1.2 — every field optional; `CIRCUIT_BREAKER_DEFAULTS` fills the gaps. */
export interface CircuitBreakerConfig {
  /** Share of failed calls that opens it, 0–1. */
  failureThreshold?: number
  windowSeconds?: number
  minimumCalls?: number
  openSeconds?: number
  [key: string]: unknown
}

export interface ConnectionConfig {
  latencyMs?: number
  capacityRps?: number
  requestRatePerSec?: number
  payloadSizeBytes?: number
  timeoutMs?: number
  /** Extra tries after a timeout, drop, or outage (synchronous connections). */
  retries?: number
  /** AAL 1.2 — wait before the first retry (default 100); doubles for each further one. */
  retryBackoffMs?: number
  /** AAL 1.2 — the caller carries on without this dependency when it fails. */
  optional?: boolean
  /** AAL 1.2 — present = on; `{}` uses the defaults. */
  circuitBreaker?: CircuitBreakerConfig
  [key: string]: unknown
}

export interface AalConnection {
  id: string
  from: string
  to: string
  type: ConnectionType
  protocol?: string
  config: ConnectionConfig
  metadata: Record<string, unknown>
}

export interface AalSystem {
  id: string
  name: string
  description?: string
}

export interface AalGroup {
  id: string
  name: string
  componentIds: string[]
  metadata: Record<string, unknown>
}

export interface AalWorkload {
  /** Component where traffic enters the system. */
  entryComponentId: string
  arrivalRatePerSec: number
}

/**
 * A fault to inject during a scenario. Kept intentionally open for v1; the
 * concrete fault catalogue (outage, degrade, added latency, …) is defined when
 * the simulation engine lands (M4/M6).
 */
export interface AalFault {
  kind: string
  targetId: string
  /** AAL 1.1 — stochastic mode: when the fault starts (s). */
  startSeconds?: number
  /** AAL 1.1 — stochastic mode: how long it lasts before recovery (s). */
  durationSeconds?: number
  [key: string]: unknown
}

export interface AalScenario {
  id: string
  name: string
  workload?: AalWorkload
  durationSeconds?: number
  seed?: number
  faults: AalFault[]
  overrides: Record<string, unknown>
  metadata: Record<string, unknown>
}

export interface AalDocument {
  aalVersion: AalVersion
  system: AalSystem
  components: AalComponent[]
  connections: AalConnection[]
  groups: AalGroup[]
  scenarios: AalScenario[]
  metadata: Record<string, unknown>
}
