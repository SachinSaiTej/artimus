import type { ArchitectureEdge, ArchitectureNode } from '@/types'
import { findEdgeById, findNodeById } from '@/models/architecture'
import { useArchitectureStore } from '@/store'

/** The currently selected node, or undefined. */
export function useSelectedNode(): ArchitectureNode | undefined {
  const nodeId = useArchitectureStore((s) => s.selection.nodeId)
  const architecture = useArchitectureStore((s) => s.architecture)
  return findNodeById(architecture, nodeId)
}

/** The currently selected edge, or undefined. */
export function useSelectedEdge(): ArchitectureEdge | undefined {
  const edgeId = useArchitectureStore((s) => s.selection.edgeId)
  const architecture = useArchitectureStore((s) => s.architecture)
  return findEdgeById(architecture, edgeId)
}
