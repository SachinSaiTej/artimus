import type {
  Editor,
  TLArrowShape,
  TLShapeId,
  TLShapePartial,
} from 'tldraw'
import { toRichText } from '@tldraw/tlschema'
import type { ArchitectureModel } from '@/types'
import { getDefaultSize } from '@/renderer'
import { edgeShapeId, nodeShapeId } from './ids'
import type { ArchitectureNodeShape } from './architecture-node-util'

/**
 * Translates an ArchitectureModel into tldraw's store: one custom shape per
 * node, one native arrow (with start/end bindings) per edge. Bindings are the
 * deliberate choice from the design review — tldraw re-resolves bound arrow
 * endpoints automatically when a node moves, so "drag node → edges follow" is
 * free and robust.
 *
 * This runs inside `editor.run(..., { history: 'ignore' })` so programmatic
 * sync never lands in the user undo stack.
 */
export function syncArchitectureToEditor(
  editor: Editor,
  model: ArchitectureModel,
): void {
  editor.run(
    () => {
      // Reconcile by clearing the shapes we own, then recreating from the model.
      const owned = editor
        .getCurrentPageShapes()
        .filter((s) => s.type === 'architecture-node' || s.type === 'arrow')
        .map((s) => s.id)
      if (owned.length > 0) editor.deleteShapes(owned)

      createNodeShapes(editor, model)
      createEdgeShapes(editor, model)
    },
    { history: 'ignore' },
  )
}

function createNodeShapes(editor: Editor, model: ArchitectureModel): void {
  const shapes: TLShapePartial<ArchitectureNodeShape>[] = model.nodes.map(
    (node) => {
      const fallback = getDefaultSize(node.type)
      return {
        id: nodeShapeId(node.id),
        type: 'architecture-node',
        x: node.x,
        y: node.y,
        props: {
          w: node.width ?? fallback.width,
          h: node.height ?? fallback.height,
          nodeType: node.type,
          nodeId: node.id,
        },
      }
    },
  )
  if (shapes.length > 0) editor.createShapes(shapes)
}

function createEdgeShapes(editor: Editor, model: ArchitectureModel): void {
  const nodeIds = new Set(model.nodes.map((n) => n.id))
  const arrowIds: TLShapeId[] = []

  for (const edge of model.edges) {
    // Dangling edges were reported as warnings by the parser; skip rendering.
    if (!nodeIds.has(edge.from) || !nodeIds.has(edge.to)) continue

    const id = edgeShapeId(edge.id)
    arrowIds.push(id)

    const dashed = edge.style?.line === 'dashed'
    const direction = edge.style?.direction ?? 'forward'

    const arrow: TLShapePartial<TLArrowShape> = {
      id,
      type: 'arrow',
      props: {
        richText: toRichText(edge.label ?? ''),
        color: 'grey',
        size: 's',
        dash: dashed ? 'dashed' : 'solid',
        arrowheadStart: direction === 'both' ? 'arrow' : 'none',
        arrowheadEnd: direction === 'none' ? 'none' : 'arrow',
      },
    }
    editor.createShape(arrow)

    // Bind both terminals to their nodes so endpoints track node movement.
    editor.createBinding({
      type: 'arrow',
      fromId: id,
      toId: nodeShapeId(edge.from),
      props: {
        terminal: 'start',
        normalizedAnchor: { x: 0.5, y: 0.5 },
        isExact: false,
        isPrecise: false,
      },
    })
    editor.createBinding({
      type: 'arrow',
      fromId: id,
      toId: nodeShapeId(edge.to),
      props: {
        terminal: 'end',
        normalizedAnchor: { x: 0.5, y: 0.5 },
        isExact: false,
        isPrecise: false,
      },
    })
  }

  // Keep edges visually beneath the node cards.
  if (arrowIds.length > 0) editor.sendToBack(arrowIds)
}
