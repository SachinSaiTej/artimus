import 'tldraw/tldraw.css'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Tldraw, react, type Editor } from 'tldraw'
import type {
  CanvasEvents,
  CanvasRendererProps,
  CanvasSelection,
} from '../canvas-renderer'
import {
  ArchitectureNodeUtil,
  type ArchitectureNodeShape,
} from './architecture-node-util'
import {
  ArchitectureNodeLookupContext,
  type NodeLookup,
} from './architecture-context'
import { syncArchitectureToEditor } from './to-tldraw'
import { decodeEdgeId } from './ids'

/**
 * The tldraw implementation of the CanvasRenderer seam — the ONLY React
 * component wired directly to the rendering backend. It:
 *   - projects the model into tldraw on load (keyed on `revision`),
 *   - reports node drags and selection back out through `events`,
 *   - exposes node content to shapes via a reference-stable lookup context.
 */
const SHAPE_UTILS = [ArchitectureNodeUtil]

export function TldrawCanvas({
  model,
  revision,
  events,
  className,
}: CanvasRendererProps) {
  const [editor, setEditor] = useState<Editor | null>(null)

  // Latest-value refs so tldraw event handlers never need re-registration.
  const eventsRef = useRef<CanvasEvents | undefined>(events)
  eventsRef.current = events
  const modelRef = useRef(model)
  modelRef.current = model

  // Reference-stable lookup backed by a ref (see architecture-context.ts).
  const nodesById = useMemo(
    () => new Map(model.nodes.map((n) => [n.id, n] as const)),
    [model],
  )
  const nodesByIdRef = useRef(nodesById)
  nodesByIdRef.current = nodesById
  const lookup = useMemo<NodeLookup>(
    () => ({ get: (id) => nodesByIdRef.current.get(id) }),
    [],
  )

  const handleMount = useCallback((mounted: Editor) => {
    setEditor(mounted)
    mounted.user.updateUserPreferences({ colorScheme: 'dark' })

    const disposers: Array<() => void> = []

    // Node drag → report new position (store persists it without a re-sync).
    disposers.push(
      mounted.sideEffects.registerAfterChangeHandler('shape', (prev, next) => {
        if (next.type !== 'architecture-node') return
        if (prev.x === next.x && prev.y === next.y) return
        const shape = next as ArchitectureNodeShape
        eventsRef.current?.onNodeMove?.(shape.props.nodeId, next.x, next.y)
      }),
    )

    // Phase 1 has no editing: keep the model authoritative by blocking node
    // deletion from the canvas.
    disposers.push(
      mounted.sideEffects.registerBeforeDeleteHandler('shape', (shape) => {
        if (shape.type === 'architecture-node') return false
        return undefined
      }),
    )

    // Selection → report selected node/edge for the inspector panel.
    disposers.push(
      react('architecture-selection', () => {
        eventsRef.current?.onSelectionChange?.(deriveSelection(mounted))
      }),
    )

    return () => {
      for (const dispose of disposers) dispose()
    }
  }, [])

  // Full re-sync only on load (revision bump), never on drag-driven model edits.
  useEffect(() => {
    if (!editor) return
    syncArchitectureToEditor(editor, modelRef.current)
    editor.zoomToFit()
  }, [editor, revision])

  return (
    <div className={className}>
      <ArchitectureNodeLookupContext.Provider value={lookup}>
        <Tldraw hideUi shapeUtils={SHAPE_UTILS} onMount={handleMount} />
      </ArchitectureNodeLookupContext.Provider>
    </div>
  )
}

function deriveSelection(editor: Editor): CanvasSelection {
  for (const id of editor.getSelectedShapeIds()) {
    const shape = editor.getShape(id)
    if (!shape) continue
    if (shape.type === 'architecture-node') {
      return {
        nodeId: (shape as ArchitectureNodeShape).props.nodeId,
        edgeId: null,
      }
    }
    if (shape.type === 'arrow') {
      const edgeId = decodeEdgeId(id)
      if (edgeId) return { nodeId: null, edgeId }
    }
  }
  return { nodeId: null, edgeId: null }
}
