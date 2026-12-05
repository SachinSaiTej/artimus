import type {
  ArchitectureEdge,
  ArchitectureModel,
  ArchitectureNode,
} from '@/types'

/**
 * Pure, side-effect-free helpers over the ArchitectureModel.
 *
 * This layer knows the *shape* of an architecture but nothing about I/O,
 * validation, state, or rendering. Keep it dependency-free so it is trivially
 * testable and reusable across every other layer.
 */

export function createEmptyArchitecture(): ArchitectureModel {
  return { nodes: [], edges: [] }
}

/** Build an id → node index for O(1) lookups (edges resolve endpoints often). */
export function indexNodesById(
  model: ArchitectureModel,
): ReadonlyMap<string, ArchitectureNode> {
  return new Map(model.nodes.map((node) => [node.id, node]))
}

export function findNodeById(
  model: ArchitectureModel,
  id: string | null | undefined,
): ArchitectureNode | undefined {
  if (!id) return undefined
  return model.nodes.find((node) => node.id === id)
}

export function findEdgeById(
  model: ArchitectureModel,
  id: string | null | undefined,
): ArchitectureEdge | undefined {
  if (!id) return undefined
  return model.edges.find((edge) => edge.id === id)
}

/**
 * Return a new model with a single node's position updated. Immutable so it
 * plays well with state stores and change detection. Returns the same
 * reference when nothing changed, so subscribers can skip no-op renders.
 */
export function withNodePosition(
  model: ArchitectureModel,
  nodeId: string,
  x: number,
  y: number,
): ArchitectureModel {
  let changed = false
  const nodes = model.nodes.map((node) => {
    if (node.id !== nodeId || (node.x === x && node.y === y)) return node
    changed = true
    return { ...node, x, y }
  })
  return changed ? { ...model, nodes } : model
}

/** Edges whose endpoints reference a node that does not exist are dangling. */
export function findDanglingEdges(
  model: ArchitectureModel,
): ArchitectureEdge[] {
  const ids = new Set(model.nodes.map((node) => node.id))
  return model.edges.filter((edge) => !ids.has(edge.from) || !ids.has(edge.to))
}
