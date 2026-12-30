/**
 * Translation between the canonical AAL document and the React Flow graph.
 * The AAL document is the source of truth; React Flow nodes/edges are a view of
 * it. These pure functions are the only place that knows both shapes, so the
 * canvas library stays swappable behind this seam (same discipline as the
 * persistence and catalogue layers).
 */
import {
  type AalComponent,
  type AalConnection,
  type AalDocument,
  type AalPlace,
  placesOf,
  type PlaceKind,
  type ConnectionType,
} from '@artimus/aal-spec'
import { MarkerType, type Edge, type Node } from '@xyflow/react'
import { decisionSummary } from './decision'
import { readIngest, readSchedules } from './provenance'
import { PLACE_SIZE } from './places'
import { PLACE_HANDLE } from './PlaceNode'

export interface ComponentNodeData extends Record<string, unknown> {
  name: string
  type: string
  /** View-only: set by the editor when validation flags this component. */
  invalid?: boolean
  /** View-only: set in Simulate mode to overlay utilization/status on the node. */
  sim?: { utilization: number | null; status: 'ok' | 'warning' | 'overloaded' }
  /** View-only: set in Simulate mode when a failure affects this component. */
  fault?: 'outage' | 'impacted'
  /** View-only: Simulate mode — single point of failure on the serving path. */
  spof?: boolean
  /** View-only: set while comparing against a snapshot. */
  diff?: 'added' | 'changed'
  /** View-only: an API path is selected; is this component on it? */
  path?: 'on' | 'off'
  /** View-only: another service of the project. `lines` for one that is not in this document. */
  neighbour?: { name: string; lines?: string[]; open: () => void }
  /** View-only: goes into the code behind this component. */
  zoom?: () => void
  /** Re-ingest no longer found this component in the source. */
  stale?: boolean
  /** Every connection to it is a call in the code that no API or job was found to use. */
  unused?: boolean
  /** What it starts on a clock: `every 5 minutes`, or `3 jobs`. */
  schedule?: string
  /** The author's note on why it is there. */
  decision?: string
  /** Set on the box of a region or zone; the node is not a component then. */
  place?: { kind: PlaceKind; lost?: boolean }
  /** View-only: where its copies run, when the box it is drawn in does not say so. */
  runsIn?: { label: string; names: string[] }
  /** View-only: its product and cloud service, once decided. */
  technology?: { label: string; logo?: string }
}
export type ComponentNode = Node<ComponentNodeData, 'component' | 'place'>

export function componentToNode(component: AalComponent): ComponentNode {
  const schedules = readSchedules(component.metadata)
  const decision = decisionSummary(component.metadata)
  return {
    id: component.id,
    type: 'component',
    position: component.position,
    data: {
      name: component.name,
      type: component.type,
      invalid: false,
      ...(readIngest(component.metadata)?.stale ? { stale: true } : {}),
      ...(schedules.length ? { schedule: schedules.length === 1 ? schedules[0]!.timing : `${schedules.length} jobs` } : {}),
      ...(decision ? { decision } : {}),
    },
  }
}

/** Boxes lie behind the lines and components; zones in front of regions. */
export function placeToNode(place: AalPlace): ComponentNode {
  return {
    id: place.id,
    type: 'place',
    position: place.position ?? { x: 0, y: 0 },
    ...(place.size ?? PLACE_SIZE[place.kind]),
    zIndex: place.kind === 'region' ? -2 : -1,
    dragHandle: `.${PLACE_HANDLE}`,
    connectable: false,
    style: { pointerEvents: 'none' },
    data: { name: place.name, type: place.kind, invalid: false, place: { kind: place.kind } },
  }
}

/** Edge styling keyed on the AAL connection semantics (sync solid, async dashed,
 * replication dotted). Shared by loaded edges and freshly created ones. */
export function edgeVisualForType(type: ConnectionType): Partial<Edge> {
  const markerEnd = { type: MarkerType.ArrowClosed, width: 18, height: 18 }
  if (type === 'asynchronous') {
    return { markerEnd, animated: true, style: { stroke: '#60a5fa', strokeWidth: 1.5, strokeDasharray: '6 4' } }
  }
  if (type === 'replication') {
    return { markerEnd, style: { stroke: '#fbbf24', strokeWidth: 1.5, strokeDasharray: '2 3' } }
  }
  return { markerEnd, style: { stroke: 'var(--color-line-strong)', strokeWidth: 1.5 } }
}

export function connectionToEdge(connection: AalConnection): Edge {
  const visual = edgeVisualForType(connection.type)
  return {
    id: connection.id,
    source: connection.from,
    target: connection.to,
    ...visual,
    ...(readIngest(connection.metadata)?.unreached
      ? { style: { ...visual.style, opacity: 0.45 } }
      : {}),
  }
}

export function documentToGraph(doc: AalDocument): { nodes: ComponentNode[]; edges: Edge[] } {
  const unusedIds = new Set(doc.connections.filter((k) => readIngest(k.metadata)?.unreached).map((k) => k.to))
  for (const k of doc.connections) if (!readIngest(k.metadata)?.unreached) unusedIds.delete(k.to)
  return {
    nodes: [
      ...placesOf(doc).map(placeToNode),
      ...doc.components.map((c) => {
        const node = componentToNode(c)
        return unusedIds.has(c.id) ? { ...node, data: { ...node.data, unused: true } } : node
      }),
    ],
    edges: doc.connections.map(connectionToEdge),
  }
}

/**
 * Fold the current React Flow node positions, and the sizes of boxes, back into a base AAL document,
 * preserving every component field the canvas doesn't own (config, metadata,
 * name). Nodes with no matching component are ignored — the component list is
 * mutated through the AAL layer, not invented here.
 */
export function applyNodePositions(doc: AalDocument, nodes: ComponentNode[]): AalDocument {
  const positionById = new Map(nodes.map((n) => [n.id, n.position]))
  const boxes = new Map(nodes.filter((n) => n.data.place).map((n) => [n.id, n]))
  return {
    ...doc,
    components: doc.components.map((component) => {
      const position = positionById.get(component.id)
      return position ? { ...component, position } : component
    }),
    groups: doc.groups.map((group) => {
      const box = group.kind && boxes.get(group.id)
      return box ? { ...group, position: box.position, size: { width: box.width!, height: box.height! } } : group
    }),
  }
}
