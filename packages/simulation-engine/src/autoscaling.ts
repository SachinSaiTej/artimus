/**
 * Autoscaling: copies of a component are added when it is busy and removed when it
 * is quiet. `capacityRps` belongs to the configured `replicas`, so one copy handles
 * capacityRps ÷ replicas.
 *
 * The rule is the one Kubernetes uses: wanted = copies × load ÷ target load.
 */
import type { AalComponent } from '@artimus/aal-spec'

export const AUTOSCALING_DEFAULTS = { targetUtilization: 0.7, startupSeconds: 30, maxFactor: 4 } as const
/** How often the load is looked at. */
export const SCALE_CHECK_SECONDS = 5
/** Copies are only removed when this long a time did not need them. */
export const SCALE_DOWN_WAIT_SECONDS = 30
/** Within this distance of the target nothing changes. */
const TOLERANCE = 0.1

export interface Autoscaling {
  min: number
  max: number
  /** Copies at the start of a run. */
  initial: number
  targetUtilization: number
  startupSeconds: number
  perCopyRps: number
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/** null when it is off, or when there is no capacity to multiply. */
export function autoscalingOf(component: AalComponent): Autoscaling | null {
  const { autoscaling, capacityRps, replicas } = component.config
  if (!autoscaling || typeof capacityRps !== 'number' || capacityRps <= 0) return null
  const configured = typeof replicas === 'number' && replicas >= 1 ? Math.floor(replicas) : 1
  const min = autoscaling.minReplicas ?? Math.min(configured, autoscaling.maxReplicas ?? configured)
  const max = autoscaling.maxReplicas ?? Math.max(min, configured * AUTOSCALING_DEFAULTS.maxFactor)
  return {
    min,
    max,
    initial: clamp(configured, min, max),
    targetUtilization: autoscaling.targetUtilization ?? AUTOSCALING_DEFAULTS.targetUtilization,
    startupSeconds: autoscaling.startupSeconds ?? AUTOSCALING_DEFAULTS.startupSeconds,
    perCopyRps: capacityRps / configured,
  }
}

/** Copies wanted after seeing `utilization` (0–1) with `copies` running. */
export function wantedCopies(scaling: Autoscaling, copies: number, utilization: number): number {
  const ratio = utilization / scaling.targetUtilization
  if (Math.abs(ratio - 1) <= TOLERANCE) return clamp(copies, scaling.min, scaling.max)
  return clamp(Math.ceil(copies * ratio - 1e-9), scaling.min, scaling.max)
}

/** Copies under a steady load, once scaling has settled. */
export function settledCopies(scaling: Autoscaling, arrivalRps: number): number {
  return clamp(Math.ceil(arrivalRps / (scaling.perCopyRps * scaling.targetUtilization) - 1e-9), scaling.min, scaling.max)
}
