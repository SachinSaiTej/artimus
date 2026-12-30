/**
 * Zod schema for AAL v1 — the structural gate from `unknown` to a typed document.
 *
 * Design choices:
 * - Open maps (`config`, `metadata`) use `.catchall(z.unknown())` / `z.record` so
 *   unknown future fields are preserved, not rejected.
 * - `aalVersion` and `component.type` are plain strings here; whether they are
 *   *supported* / *known* is a semantic concern handled in `validate.ts` (so we can
 *   return friendly errors/warnings instead of opaque schema failures).
 * - `.default(...)` lets minimal input (just `system`) parse into a full document.
 */
import { z } from 'zod'
import { CONNECTION_TYPES } from './catalogue'
import { CLOUDS, PLACE_KINDS, TRAFFIC_SHAPES } from './types'

const metadataSchema = z.record(z.string(), z.unknown()).default({})

const positionSchema = z
  .object({ x: z.number(), y: z.number() })
  .default({ x: 0, y: 0 })

const componentConfigSchema = z
  .object({
    capacityRps: z.number().nonnegative().optional(),
    processingLatencyMs: z.number().nonnegative().optional(),
    /** AAL 1.1 — redundant instances (availability only; capacityRps stays the total). */
    replicas: z.number().int().min(1).optional(),
    /** AAL 1.1 — single-instance availability, 0–1 (default comes from the catalogue type). */
    availability: z.number().min(0).max(1).optional(),
    /** AAL 1.1 — max queued requests (stochastic mode drops beyond it); unset = unbounded. */
    queueCapacity: z.number().int().nonnegative().optional(),
    /** AAL 1.2 — replaces the built-in price estimate for the whole component. */
    monthlyCostUsd: z.number().nonnegative().optional(),
    /** AAL 1.3 — add and remove copies with the load. Present = on; `{}` uses the defaults. */
    autoscaling: z
      .object({
        minReplicas: z.number().int().min(1).optional(),
        maxReplicas: z.number().int().min(1).optional(),
        /** Load that adds a copy, 0–1. */
        targetUtilization: z.number().positive().max(1).optional(),
        startupSeconds: z.number().nonnegative().optional(),
      })
      .catchall(z.unknown())
      .refine((a) => a.minReplicas === undefined || a.maxReplicas === undefined || a.minReplicas <= a.maxReplicas, {
        message: 'minReplicas must not be more than maxReplicas',
      })
      .optional(),
    /** AAL 1.5 — a copy in another region that takes over when the component's own region is lost. */
    standby: z
      .object({
        regionId: z.string().min(1),
        switchSeconds: z.number().nonnegative().optional(),
        lagSeconds: z.number().nonnegative().optional(),
      })
      .catchall(z.unknown())
      .optional(),
  })
  .catchall(z.unknown())
  .default({})

const componentSchema = z.object({
  id: z.string().min(1),
  type: z.string().min(1),
  /** AAL 1.5 — the real product, such as `kafka`. */
  product: z.string().min(1).optional(),
  name: z.string().min(1),
  position: positionSchema,
  config: componentConfigSchema,
  metadata: metadataSchema,
})

const connectionConfigSchema = z
  .object({
    latencyMs: z.number().nonnegative().optional(),
    capacityRps: z.number().nonnegative().optional(),
    requestRatePerSec: z.number().nonnegative().optional(),
    payloadSizeBytes: z.number().nonnegative().optional(),
    timeoutMs: z.number().nonnegative().optional(),
    /** Extra tries after a timeout, drop, or outage (synchronous connections). */
    retries: z.number().int().nonnegative().optional(),
    /** AAL 1.2 — wait before the first retry; doubles for each further one. */
    retryBackoffMs: z.number().nonnegative().optional(),
    /** AAL 1.2 — the caller carries on without this dependency when it fails. */
    optional: z.boolean().optional(),
    /** AAL 1.2 — stop calling a failing dependency for a while. Present = on; `{}` uses the defaults. */
    circuitBreaker: z
      .object({
        /** Share of failed calls that opens it, 0–1. */
        failureThreshold: z.number().positive().max(1).optional(),
        windowSeconds: z.number().positive().optional(),
        minimumCalls: z.number().int().positive().optional(),
        openSeconds: z.number().positive().optional(),
      })
      .catchall(z.unknown())
      .optional(),
  })
  .catchall(z.unknown())
  .default({})

const connectionSchema = z.object({
  id: z.string().min(1),
  from: z.string().min(1),
  to: z.string().min(1),
  type: z.enum(CONNECTION_TYPES).default('synchronous'),
  protocol: z.string().optional(),
  config: connectionConfigSchema,
  metadata: metadataSchema,
})

const systemSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().optional(),
})

const groupSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  componentIds: z.array(z.string()).default([]),
  /** AAL 1.4 — region or zone; absent = a logical group. */
  kind: z.enum(PLACE_KINDS).optional(),
  parentId: z.string().min(1).optional(),
  /** AAL 1.5 — for a region on another cloud than the rest of the design. */
  cloud: z.enum(CLOUDS).optional(),
  position: z.object({ x: z.number(), y: z.number() }).optional(),
  size: z.object({ width: z.number().positive(), height: z.number().positive() }).optional(),
  metadata: metadataSchema,
})

const workloadSchema = z.object({
  entryComponentId: z.string().min(1),
  arrivalRatePerSec: z.number().nonnegative(),
  /** AAL 1.3 — how the rate changes over the run (stochastic mode); absent = steady. */
  traffic: z
    .object({
      shape: z.enum(TRAFFIC_SHAPES),
      peakMultiplier: z.number().min(1).max(100).optional(),
    })
    .optional(),
})

/** AAL 1.3 — one kind of request and the connections it uses. */
const requestTypeSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  share: z.number().nonnegative(),
  connectionIds: z.array(z.string()).default([]),
})

const faultSchema = z
  .object({
    kind: z.string().min(1),
    targetId: z.string().min(1),
    /** AAL 1.1 — when the fault begins (stochastic mode), seconds from start. */
    startSeconds: z.number().nonnegative().optional(),
    /** AAL 1.1 — how long it lasts before recovery; unset = until the end. */
    durationSeconds: z.number().positive().optional(),
  })
  .catchall(z.unknown())

const scenarioSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  workload: workloadSchema.optional(),
  durationSeconds: z.number().positive().optional(),
  seed: z.number().int().optional(),
  faults: z.array(faultSchema).default([]),
  overrides: z.record(z.string(), z.unknown()).default({}),
  metadata: metadataSchema,
})

export const aalDocumentSchema = z.object({
  aalVersion: z.string().min(1),
  system: systemSchema,
  components: z.array(componentSchema).default([]),
  connections: z.array(connectionSchema).default([]),
  groups: z.array(groupSchema).default([]),
  scenarios: z.array(scenarioSchema).default([]),
  requestTypes: z.array(requestTypeSchema).optional(),
  /** AAL 1.4 — round trip added between places, ms. */
  network: z.object({ betweenZonesMs: z.number().nonnegative().optional(), betweenRegionsMs: z.number().nonnegative().optional() }).optional(),
  /** AAL 1.5 — the cloud the design runs on. */
  cloud: z.enum(CLOUDS).optional(),
  metadata: metadataSchema,
})
