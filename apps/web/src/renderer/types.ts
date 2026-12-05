import type { FC } from 'react'
import type { ArchitectureNode } from '@/types'

/**
 * Contract every architecture shape renderer implements.
 *
 * These props are intentionally rendering-backend-agnostic: a shape component
 * receives a plain ArchitectureNode plus interaction flags and returns React.
 * It never imports tldraw, so the exact same components are reusable by any
 * future Canvas Adapter (React Flow, Konva, raw SVG…).
 */
export interface ArchitectureShapeProps {
  node: ArchitectureNode
  selected: boolean
  hovered: boolean
}

export type ArchitectureShapeComponent = FC<ArchitectureShapeProps>

export interface ShapeSize {
  width: number
  height: number
}

/**
 * A registry entry — the single source of truth for a type's presentation.
 * `defaultSize`, `label`, and `accent` are *rendering* concerns (not model
 * concerns), so they live here. Both the canvas renderer and the inspector read
 * `label`/`accent` from the registry, so they never drift apart. The adapter
 * resolves effective size as `node.width ?? definition.defaultSize`.
 */
export interface ShapeDefinition {
  type: string
  component: ArchitectureShapeComponent
  defaultSize: ShapeSize
  /** Human-readable kind label, e.g. "Load Balancer". */
  label: string
  /** Accent color for this type (badges, icon tint). */
  accent: string
}
