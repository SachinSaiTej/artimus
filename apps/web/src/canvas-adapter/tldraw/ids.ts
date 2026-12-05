import { createShapeId, type TLShapeId } from 'tldraw'

/**
 * Deterministic, reversible mapping between model ids and tldraw shape ids.
 * Deterministic ids let `syncArchitectureToEditor` reconcile by id, and the
 * prefixes let selection handling recover which model entity a shape represents.
 */
const NODE_PREFIX = 'an_' // architecture node
const EDGE_PREFIX = 'ae_' // architecture edge (rendered as a tldraw arrow)

const SHAPE_ID_PREFIX = 'shape:'

export function nodeShapeId(modelNodeId: string): TLShapeId {
  return createShapeId(`${NODE_PREFIX}${modelNodeId}`)
}

export function edgeShapeId(modelEdgeId: string): TLShapeId {
  return createShapeId(`${EDGE_PREFIX}${modelEdgeId}`)
}

/** Recover the model edge id from an arrow shape id, or null if it isn't ours. */
export function decodeEdgeId(shapeId: TLShapeId): string | null {
  const raw = shapeId.slice(SHAPE_ID_PREFIX.length)
  return raw.startsWith(EDGE_PREFIX) ? raw.slice(EDGE_PREFIX.length) : null
}
