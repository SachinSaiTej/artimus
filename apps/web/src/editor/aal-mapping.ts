/**
 * Translation between the canonical AAL document and the React Flow graph.
 * The AAL document is the source of truth; React Flow nodes/edges are a view of
 * it. These pure functions are the only place that knows both shapes, so the
 * canvas library stays swappable behind this seam (same discipline as the
 * persistence and catalogue layers).
 */
import {
  getComponentTypeDef,
  type AalComponent,
  type AalConnection,
  type AalDocument,
} from '@artimus/aal-spec'
import type { Edge, Node } from '@xyflow/react'

export interface ComponentNodeData extends Record<string, unknown> {
  name: string
  type: string
}
export type ComponentNode = Node<ComponentNodeData, 'component'>

export function componentToNode(component: AalComponent): ComponentNode {
  return {
    id: component.id,
    type: 'component',
    position: component.position,
    data: { name: component.name, type: component.type },
  }
}

export function connectionToEdge(connection: AalConnection): Edge {
  return {
    id: connection.id,
    source: connection.from,
    target: connection.to,
  }
}

export function documentToGraph(doc: AalDocument): { nodes: ComponentNode[]; edges: Edge[] } {
  return {
    nodes: doc.components.map(componentToNode),
    edges: doc.connections.map(connectionToEdge),
  }
}

/**
 * Fold the current React Flow node positions back into a base AAL document,
 * preserving every component field the canvas doesn't own (config, metadata,
 * name). Nodes with no matching component are ignored — the component list is
 * mutated through the AAL layer, not invented here.
 */
export function applyNodePositions(doc: AalDocument, nodes: ComponentNode[]): AalDocument {
  const positionById = new Map(nodes.map((n) => [n.id, n.position]))
  return {
    ...doc,
    components: doc.components.map((component) => {
      const position = positionById.get(component.id)
      return position ? { ...component, position } : component
    }),
  }
}

/** Build a new AAL component from a catalogue type dropped at a canvas position. */
export function makeComponent(
  type: string,
  position: { x: number; y: number },
  id: string,
  existingNames: Iterable<string>,
): AalComponent {
  const def = getComponentTypeDef(type)
  const label = def?.label ?? type
  return {
    id,
    type,
    name: uniqueName(label, existingNames),
    position,
    config: { ...(def?.defaultConfig ?? {}) },
    metadata: {},
  }
}

/** "Service", "Service 2", "Service 3", … so dropped nodes never collide on name. */
function uniqueName(base: string, existing: Iterable<string>): string {
  const taken = new Set(existing)
  if (!taken.has(base)) return base
  let n = 2
  while (taken.has(`${base} ${n}`)) n += 1
  return `${base} ${n}`
}
