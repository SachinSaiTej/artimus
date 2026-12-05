import { createContext } from 'react'
import type { ArchitectureNode } from '@/types'

/**
 * A stable lookup from model node id → current ArchitectureNode, provided by
 * TldrawCanvas and consumed by the custom shape's renderer.
 *
 * Why a lookup instead of putting node content in tldraw shape props: it keeps
 * the model the single source of truth (tldraw stores only geometry + ids) and,
 * because the provided value is reference-stable, updating node content never
 * forces a global re-render of every shape.
 */
export interface NodeLookup {
  get(nodeId: string): ArchitectureNode | undefined
}

export const ArchitectureNodeLookupContext = createContext<NodeLookup>({
  get: () => undefined,
})
