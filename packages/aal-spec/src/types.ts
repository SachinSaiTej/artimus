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
  /** AAL 1.3 — present = on; `{}` uses the defaults. */
  autoscaling?: AutoscalingConfig
  /** AAL 1.5 — a copy in another region that takes over when the component's own region is lost. */
  standby?: StandbyConfig
  [key: string]: unknown
}

/** AAL 1.5 — `standbyOf` in the simulation engine fills the gaps. */
export interface StandbyConfig {
  /** A region the component does not run in. */
  regionId: string
  /** How long it takes until the standby copy works. */
  switchSeconds?: number
  /** How far behind its data is: what was written last is lost. */
  lagSeconds?: number
  [key: string]: unknown
}

/** AAL 1.3 — every field optional; `autoscalingOf` in the simulation engine fills the gaps. */
export interface AutoscalingConfig {
  minReplicas?: number
  maxReplicas?: number
  /** Load that adds a copy, 0–1. */
  targetUtilization?: number
  /** How long a new copy takes before it can work. */
  startupSeconds?: number
  [key: string]: unknown
}

export interface AalComponent {
  id: string
  /** Vendor-neutral type id (see catalogue). Unknown types are allowed (degrade). */
  type: string
  /** AAL 1.5 — the real product, such as `kafka` (see products). Unknown ones are allowed. */
  product?: string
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
  /** AAL 1.4 — a place where copies run. Absent: a logical group, which nothing is drawn or simulated for. */
  kind?: PlaceKind
  /** AAL 1.4 — the region a zone is in. */
  parentId?: string
  /** AAL 1.5 — for a region on another cloud than the rest of the design. */
  cloud?: Cloud
  /** AAL 1.4 — top-left corner and size on the canvas. */
  position?: Position
  size?: Size
  metadata: Record<string, unknown>
}

/** AAL 1.5 */
export const CLOUDS = ['aws', 'gcp', 'azure'] as const
export type Cloud = (typeof CLOUDS)[number]

/** AAL 1.4 */
export const PLACE_KINDS = ['region', 'zone'] as const
export type PlaceKind = (typeof PLACE_KINDS)[number]

export interface Size {
  width: number
  height: number
}

/** AAL 1.4 — extra time a call takes there and back when it leaves its zone or region. */
export interface AalNetwork {
  betweenZonesMs?: number
  betweenRegionsMs?: number
}

export interface AalWorkload {
  /** Component where traffic enters the system. */
  entryComponentId: string
  arrivalRatePerSec: number
  /** AAL 1.3 — stochastic mode; absent = steady. */
  traffic?: TrafficPattern
}

/** AAL 1.3 */
export const TRAFFIC_SHAPES = ['steady', 'spike', 'day'] as const
export type TrafficShape = (typeof TRAFFIC_SHAPES)[number]

export interface TrafficPattern {
  shape: TrafficShape
  /** The highest rate, as a multiple of `arrivalRatePerSec`. */
  peakMultiplier?: number
}

/** AAL 1.3 — one kind of request, such as "Place order", and its own path through the design. */
export interface AalRequestType {
  id: string
  name: string
  /** Weight among all types; 90 and 10 mean 90% and 10%. */
  share: number
  /** The connections it uses. */
  connectionIds: string[]
}

/**
 * A fault to inject during a scenario. Kept intentionally open for v1; the
 * concrete fault catalogue (outage, degrade, added latency, …) is defined when
 * the simulation engine lands.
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
  /** AAL 1.3 — absent or empty: every request uses every connection. */
  requestTypes?: AalRequestType[]
  /** AAL 1.4 — absent: `NETWORK_DEFAULTS`. Only matters between regions and zones. */
  network?: AalNetwork
  /** AAL 1.5 — the cloud the design runs on; absent: not decided. */
  cloud?: Cloud
  metadata: Record<string, unknown>
}
