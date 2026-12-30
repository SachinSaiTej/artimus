/**
 * UI presentation registry — the apps/web-side mapping from an AAL component
 * `type` to its visual identity (icon + accent). AAL itself is asset-free (see
 * the catalogue note in @artimus/aal-spec); presentation lives here so any
 * renderer can sit on top of the same semantic catalogue. Built FROM the
 * catalogue so a new catalogue type surfaces here immediately (with a fallback).
 */
import {
  COMPONENT_CATALOGUE,
  COMPONENT_CATEGORIES,
  type ComponentCategory,
  type ComponentTypeDef,
} from '@artimus/aal-spec'
import {
  Monitor,
  Globe,
  Scale,
  Network,
  Cloud,
  Shield,
  Server,
  Cpu,
  Clock,
  Zap,
  Database,
  Table,
  MemoryStick,
  HardDrive,
  Search,
  Inbox,
  Radio,
  Layers,
  Building2,
  Box,
  type LucideIcon,
} from 'lucide-react'

/** Accent + human label per semantic category. */
export const CATEGORY_PRESENTATION: Record<
  ComponentCategory,
  { label: string; accent: string }
> = {
  networking: { label: 'Networking', accent: '#a78bfa' },
  application: { label: 'Application', accent: '#34d399' },
  data: { label: 'Data', accent: '#fbbf24' },
  messaging: { label: 'Messaging', accent: '#60a5fa' },
  resilience: { label: 'Resilience', accent: '#f472b6' },
}

/** type id → icon. Any type absent here falls back to a generic box. */
const ICON_BY_TYPE: Record<string, LucideIcon> = {
  client: Monitor,
  dns: Globe,
  load_balancer: Scale,
  api_gateway: Network,
  cdn: Cloud,
  firewall: Shield,
  service: Server,
  worker: Cpu,
  scheduler: Clock,
  serverless_function: Zap,
  relational_database: Database,
  nosql_database: Table,
  cache: MemoryStick,
  object_storage: HardDrive,
  search_index: Search,
  message_queue: Inbox,
  event_stream: Radio,
  replica_group: Layers,
  availability_zone: Building2,
}

export interface ComponentPresentation {
  icon: LucideIcon
  accent: string
  categoryLabel: string
}

/** Presentation for a type, with safe fallbacks for unknown/catalogue-less types. */
export function getPresentation(type: string, category?: ComponentCategory): ComponentPresentation {
  const cat = category ?? 'application'
  return {
    icon: ICON_BY_TYPE[type] ?? Box,
    accent: CATEGORY_PRESENTATION[cat]?.accent ?? '#9aa0aa',
    categoryLabel: CATEGORY_PRESENTATION[cat]?.label ?? 'Other',
  }
}

export interface PaletteGroup {
  category: ComponentCategory
  label: string
  accent: string
  items: ComponentTypeDef[]
}

/** The box called Zone replaces this component. Designs that have it still open and work. */
const NOT_IN_PALETTE = new Set(['availability_zone'])

/** The catalogue grouped by category, in a stable UI order, for the palette. */
export const PALETTE_GROUPS: PaletteGroup[] = COMPONENT_CATEGORIES.map((category) => ({
  category,
  label: CATEGORY_PRESENTATION[category].label,
  accent: CATEGORY_PRESENTATION[category].accent,
  items: COMPONENT_CATALOGUE.filter((def) => def.category === category && !NOT_IN_PALETTE.has(def.type)),
}))

/** MIME used for palette → canvas drag payloads. */
export const EDITOR_DND_MIME = 'application/artimus-component'
