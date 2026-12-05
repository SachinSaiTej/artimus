import { create } from 'zustand'
import type { ArchitectureModel } from '@/types'
import { createEmptyArchitecture, withNodePosition } from '@/models/architecture'
import {
  parseArchitecture,
  type ArchitectureParseError,
  type ParseIssue,
} from '@/parser'

export interface Selection {
  nodeId: string | null
  edgeId: string | null
}

export interface Viewport {
  x: number
  y: number
  zoom: number
}

/**
 * Reserved slices — typed but inert in Phase 1. They exist so Phase 2+ features
 * are *additive* (fill in behavior) rather than *surgical* (reshape the store).
 */
export interface HistorySlice {
  past: ArchitectureModel[]
  future: ArchitectureModel[]
  enabled: boolean
}
export interface AiSlice {
  status: 'idle' | 'generating' | 'error'
  lastPrompt: string | null
  lastResponse: unknown
}
export interface LayoutSlice {
  engine: 'none' | 'elk' | 'dagre'
  running: boolean
}

export interface ArchitectureState {
  /** The source of truth. Every visualization derives from this. */
  architecture: ArchitectureModel
  /**
   * Bumps ONLY on a full model load (loadArchitecture/setArchitecture), never
   * on incremental position edits. The canvas subscribes to `revision` for full
   * re-renders; position edits update the model for persistence/inspector
   * without triggering a re-render that would fight an in-progress drag.
   */
  revision: number

  selection: Selection
  viewport: Viewport

  loadError: ArchitectureParseError | null
  warnings: ParseIssue[]

  // Reserved for future phases.
  history: HistorySlice
  ai: AiSlice
  layout: LayoutSlice

  /** Parse untrusted input and, if valid, make it the current architecture. */
  loadArchitecture: (input: unknown) => boolean
  /** Replace the architecture with an already-validated model. */
  setArchitecture: (model: ArchitectureModel) => void
  /** Persist a node's new position WITHOUT bumping revision (see above). */
  setNodePosition: (nodeId: string, x: number, y: number) => void
  setSelection: (selection: Partial<Selection>) => void
  clearSelection: () => void
  setViewport: (viewport: Viewport) => void
}

const EMPTY_SELECTION: Selection = { nodeId: null, edgeId: null }

function initialArchitecture(): {
  model: ArchitectureModel
  warnings: ParseIssue[]
  error: ArchitectureParseError | null
} {
  return { model: createEmptyArchitecture(), warnings: [], error: null }
}

export const useArchitectureStore = create<ArchitectureState>((set, get) => {
  const initial = initialArchitecture()
  return {
    architecture: initial.model,
    revision: 0,
    selection: EMPTY_SELECTION,
    viewport: { x: 0, y: 0, zoom: 1 },
    loadError: initial.error,
    warnings: initial.warnings,

    history: { past: [], future: [], enabled: false },
    ai: { status: 'idle', lastPrompt: null, lastResponse: null },
    layout: { engine: 'none', running: false },

    loadArchitecture: (input) => {
      const result = parseArchitecture(input)
      if (!result.ok) {
        set({ loadError: result.error })
        return false
      }
      set((state) => ({
        architecture: result.model,
        revision: state.revision + 1,
        selection: EMPTY_SELECTION,
        loadError: null,
        warnings: result.warnings,
      }))
      return true
    },

    setArchitecture: (model) => {
      set((state) => ({
        architecture: model,
        revision: state.revision + 1,
        selection: EMPTY_SELECTION,
        loadError: null,
        warnings: [],
      }))
    },

    setNodePosition: (nodeId, x, y) => {
      const next = withNodePosition(get().architecture, nodeId, x, y)
      if (next === get().architecture) return
      set({ architecture: next }) // deliberately no revision bump
    },

    setSelection: (selection) => {
      set((state) => ({ selection: { ...state.selection, ...selection } }))
    },

    clearSelection: () => set({ selection: EMPTY_SELECTION }),

    setViewport: (viewport) => set({ viewport }),
  }
})
