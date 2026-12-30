/**
 * Auto-layout for AAL documents. ELK's layered algorithm places components in
 * columns that follow the connections left to right, which suits request flow.
 * Pure with respect to the document: it returns positions and never mutates.
 * Deterministic: the same document always gets the same layout.
 */
import type { AalDocument, Position } from '@artimus/aal-spec'
import type { ElkNode } from 'elkjs/lib/elk.bundled.js'

/** The parts of an AAL document that a layout depends on. */
export interface LayoutGraph {
  components: readonly { id: string }[]
  connections: readonly { id: string; from: string; to: string }[]
}

export interface LayoutOptions {
  /** Node sizes by component id; unknown ids use the default size. */
  sizes?: Record<string, { width: number; height: number }>
  defaultSize?: { width: number; height: number }
  /** Which way connections point (default RIGHT). */
  direction?: 'RIGHT' | 'DOWN'
  /** Gap between nodes in the same column (default 40). */
  nodeSpacing?: number
  /** Gap between columns (default 90). */
  layerSpacing?: number
  /** Top-left corner of the laid-out diagram (default 0,0). */
  origin?: Position
}

export const DEFAULT_NODE_SIZE = { width: 200, height: 56 }

type ElkInstance = { layout: (graph: ElkNode) => Promise<ElkNode> }
let elkPromise: Promise<ElkInstance> | null = null

/** ELK is large (~1.5 MB); load it once, on first use. */
function loadElk(): Promise<ElkInstance> {
  elkPromise ??= import('elkjs/lib/elk.bundled.js').then(({ default: Elk }) => new Elk())
  return elkPromise
}

/** A region or zone: drawn around its components and the boxes inside it. */
export interface LayoutBox {
  id: string
  parentId?: string
  componentIds: readonly string[]
}

export interface LayoutWithBoxes {
  positions: Record<string, Position>
  boxes: Record<string, { position: Position; size: { width: number; height: number } }>
}

/** Room for the name of a box above what is in it. */
const BOX_PADDING = '[top=52,left=28,bottom=28,right=28]'
const EMPTY_BOX = { width: 220, height: 130 }

/** Compute a position for every component. Connections to unknown ids are ignored. */
export async function computeLayout(doc: LayoutGraph, options: LayoutOptions = {}): Promise<Record<string, Position>> {
  return (await computeLayoutWithBoxes(doc, [], options)).positions
}

/** Like `computeLayout`, with some components kept together inside boxes. A component is in one box at most. */
export async function computeLayoutWithBoxes(doc: LayoutGraph, boxes: readonly LayoutBox[], options: LayoutOptions = {}): Promise<LayoutWithBoxes> {
  if (doc.components.length + boxes.length === 0) return { positions: {}, boxes: {} }
  const size = options.defaultSize ?? DEFAULT_NODE_SIZE
  const ids = new Set(doc.components.map((c) => c.id))
  const leaves = new Map<string, ElkNode>(doc.components.map((c) => [c.id, { id: c.id, ...(options.sizes?.[c.id] ?? size) }]))
  // Boxes do not take these over from the graph around them.
  const spacing = {
    'elk.spacing.nodeNode': String(options.nodeSpacing ?? 40),
    'elk.layered.spacing.nodeNodeBetweenLayers': String(options.layerSpacing ?? 90),
    'elk.spacing.componentComponent': String((options.nodeSpacing ?? 40) * 2),
  }
  const boxNodes = new Map<string, ElkNode>(boxes.map((b) => [b.id, { id: b.id, layoutOptions: { ...spacing, 'elk.padding': BOX_PADDING }, children: [] }]))
  const nested = new Set<string>()
  const nest = (id: string, node: ElkNode | undefined, into: ElkNode | undefined) => {
    if (!node || !into || nested.has(id)) return
    into.children!.push(node)
    nested.add(id)
  }
  for (const b of boxes) {
    for (const id of b.componentIds) nest(id, leaves.get(id), boxNodes.get(b.id))
    if (b.parentId) nest(b.id, boxNodes.get(b.id), boxNodes.get(b.parentId))
  }
  for (const node of boxNodes.values()) if (node.children!.length === 0) Object.assign(node, EMPTY_BOX)
  const graph: ElkNode = {
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': options.direction ?? 'RIGHT',
      ...spacing,
      'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF',
      'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
      'elk.edgeRouting': 'SPLINES',
      'elk.padding': '[top=0,left=0,bottom=0,right=0]',
      ...(boxes.length > 0 ? { 'elk.hierarchyHandling': 'INCLUDE_CHILDREN' } : {}),
    },
    children: [...boxNodes, ...leaves].filter(([id]) => !nested.has(id)).map(([, node]) => node),
    edges: doc.connections
      .filter((c) => ids.has(c.from) && ids.has(c.to) && c.from !== c.to)
      .map((c) => ({ id: c.id, sources: [c.from], targets: [c.to] })),
  }
  const elk = await loadElk()
  const laidOut = await elk.layout(graph)
  const origin = options.origin ?? { x: 0, y: 0 }
  const out: LayoutWithBoxes = { positions: {}, boxes: {} }
  const place = (nodes: readonly ElkNode[], x: number, y: number) => {
    for (const child of nodes) {
      const [left, top] = [x + (child.x ?? 0), y + (child.y ?? 0)]
      const position = { x: Math.round(left), y: Math.round(top) }
      if (!boxNodes.has(child.id)) out.positions[child.id] = position
      else {
        out.boxes[child.id] = { position, size: { width: Math.round(child.width ?? 0), height: Math.round(child.height ?? 0) } }
        place(child.children ?? [], left, top)
      }
    }
  }
  place(laidOut.children ?? [], origin.x, origin.y)
  return out
}

/** Return a copy of the document with every component repositioned. */
export async function layoutDocument(doc: AalDocument, options: LayoutOptions = {}): Promise<AalDocument> {
  const positions = await computeLayout(doc, options)
  return {
    ...doc,
    components: doc.components.map((c) => (positions[c.id] ? { ...c, position: positions[c.id]! } : c)),
  }
}
