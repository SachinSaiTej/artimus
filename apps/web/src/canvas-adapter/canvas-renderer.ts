import type { FC } from 'react'
import type { ArchitectureModel } from '@/types'

/**
 * The Canvas seam — the single contract between the application and whatever
 * rendering backend draws the architecture. NOTHING in this file (or anything
 * that imports it) references tldraw. To swap the backend (React Flow, Konva,
 * SVG…), implement a new `CanvasRenderer` with these props; no other layer
 * changes. The boundary is enforced by `scripts/check-boundaries.mjs`.
 */

export interface CanvasSelection {
  nodeId: string | null
  edgeId: string | null
}

export interface CanvasEvents {
  /** Fired when the user drags a node to a new position. */
  onNodeMove?: (nodeId: string, x: number, y: number) => void
  /** Fired when the set of selected node/edge changes. */
  onSelectionChange?: (selection: CanvasSelection) => void
}

export interface CanvasRendererProps {
  /** The architecture to visualize. */
  model: ArchitectureModel
  /**
   * Increments only when `model` is a full replacement (a load), never on
   * incremental position edits. The backend keys full re-syncs on this so it
   * doesn't fight an in-progress drag.
   */
  revision: number
  events?: CanvasEvents
  className?: string
}

/** A rendering backend is any component satisfying this props contract. */
export type CanvasRenderer = FC<CanvasRendererProps>
