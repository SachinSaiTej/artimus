/**
 * Pure helpers for the simulation view: picking a sensible default entry
 * component, and mapping a component's simulation status to a canvas color.
 * Kept free of React so they can be unit-tested directly.
 */
import { getComponentTypeDef, type AalDocument } from '@artimus/aal-spec'
import type { ComponentMetrics, ComponentStatus, StochasticComponentMetrics } from '@artimus/simulation-engine'

/** Predefined default arrival rate the Simulate panel pre-fills (editable per run). */
/** The load a component is judged by: its busiest moment when traffic or copies change, else the average. */
export function judgedUtilization(metrics: ComponentMetrics): number | null {
  return (metrics as Partial<StochasticComponentMetrics>).peakUtilization ?? metrics.utilization
}

export const DEFAULT_ARRIVAL_RATE_RPS = 1000

/**
 * Choose where traffic enters: prefer a `source`-behaviour component (e.g. a
 * client), else a component with no inbound connections, else the first one.
 */
export function pickDefaultEntry(doc: AalDocument): string | null {
  const source = doc.components.find(
    (c) => getComponentTypeDef(c.type)?.simulationBehavior === 'source',
  )
  if (source) return source.id

  const hasInbound = new Set(doc.connections.map((c) => c.to))
  const root = doc.components.find((c) => !hasInbound.has(c.id))
  if (root) return root.id

  return doc.components[0]?.id ?? null
}

export const STATUS_COLOR: Record<ComponentStatus, string> = {
  ok: '#34d399',
  warning: '#fbbf24',
  overloaded: '#f87171',
}

/** Canvas color for a component given its simulation status (null util = uncapped). */
export function utilizationColor(status: ComponentStatus, utilization: number | null): string {
  if (utilization === null) return '#64748b' // uncapped: neutral slate
  return STATUS_COLOR[status]
}

/** Compact human label for a utilization value. */
export function formatUtilization(utilization: number | null): string {
  if (utilization === null) return '—'
  return `${Math.round(utilization * 100)}%`
}
