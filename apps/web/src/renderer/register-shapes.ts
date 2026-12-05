import {
  Archive,
  Box,
  Clock,
  Cloud,
  Cpu,
  Gauge,
  Globe,
  Layers,
  Monitor,
  Network,
  Server,
  Shield,
  Split,
  Waypoints,
  Zap,
} from 'lucide-react'
import type { NodeType } from '@/types'
import {
  registerFallbackShape,
  registerShape,
} from './shape-registry'
import { defineCardShape } from './components/define-shape'
import { DatabaseShape } from './components/DatabaseShape'
import type { ShapeSize } from './types'

/**
 * Renderer composition root. Every architecture component type is bound to a
 * concrete renderer here — the *only* place that enumerates the catalog. Adding
 * a new component type is one line; no other layer changes.
 *
 * Import this module once (via `setupRenderer`) before the canvas mounts.
 */
const CARD_SIZE: ShapeSize = { width: 210, height: 74 }
const DB_SIZE: ShapeSize = { width: 184, height: 96 }

interface CardSpec {
  type: Exclude<NodeType, 'database'>
  icon: Parameters<typeof defineCardShape>[0]['icon']
  accent: string
  kindLabel: string
}

const CARD_SHAPES: CardSpec[] = [
  { type: 'service', icon: Server, accent: '#6366f1', kindLabel: 'Service' },
  { type: 'cache', icon: Gauge, accent: '#f43f5e', kindLabel: 'Cache' },
  { type: 'queue', icon: Layers, accent: '#f59e0b', kindLabel: 'Queue' },
  { type: 'kafka', icon: Waypoints, accent: '#fb923c', kindLabel: 'Kafka' },
  { type: 'redis', icon: Zap, accent: '#ef4444', kindLabel: 'Redis' },
  { type: 'apiGateway', icon: Network, accent: '#8b5cf6', kindLabel: 'API Gateway' },
  { type: 'loadBalancer', icon: Split, accent: '#06b6d4', kindLabel: 'Load Balancer' },
  { type: 'client', icon: Monitor, accent: '#3b82f6', kindLabel: 'Client' },
  { type: 'worker', icon: Cpu, accent: '#a855f7', kindLabel: 'Worker' },
  { type: 'storageBucket', icon: Archive, accent: '#14b8a6', kindLabel: 'Storage' },
  { type: 'externalApi', icon: Globe, accent: '#ec4899', kindLabel: 'External API' },
  { type: 'cdn', icon: Cloud, accent: '#0ea5e9', kindLabel: 'CDN' },
  { type: 'cronJob', icon: Clock, accent: '#64748b', kindLabel: 'Cron Job' },
  { type: 'authService', icon: Shield, accent: '#22c55e', kindLabel: 'Auth Service' },
]

let initialized = false

/** Idempotent renderer setup. Safe to call from multiple entry points. */
export function setupRenderer(): void {
  if (initialized) return
  initialized = true

  for (const spec of CARD_SHAPES) {
    registerShape({
      type: spec.type,
      component: defineCardShape({
        icon: spec.icon,
        accent: spec.accent,
        kindLabel: spec.kindLabel,
      }),
      defaultSize: CARD_SIZE,
      label: spec.kindLabel,
      accent: spec.accent,
    })
  }

  // Bespoke, non-card renderer.
  registerShape({
    type: 'database',
    component: DatabaseShape,
    defaultSize: DB_SIZE,
    label: 'Database',
    accent: '#10b981',
  })

  // Unknown/future types degrade to a neutral card instead of crashing.
  registerFallbackShape({
    type: '__fallback__',
    component: defineCardShape({ icon: Box, accent: '#64748b', kindLabel: 'Component' }),
    defaultSize: CARD_SIZE,
    label: 'Component',
    accent: '#64748b',
  })
}
