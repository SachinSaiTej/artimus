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

/** Compute a position for every component. Connections to unknown ids are ignored. */
export async function computeLayout(doc: LayoutGraph, options: LayoutOptions = {}): Promise<Record<string, Position>> {
  if (doc.components.length === 0) return {}
  const size = options.defaultSize ?? DEFAULT_NODE_SIZE
  const ids = new Set(doc.components.map((c) => c.id))
  const graph: ElkNode = {
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': options.direction ?? 'RIGHT',
      'elk.spacing.nodeNode': String(options.nodeSpacing ?? 40),
      'elk.layered.spacing.nodeNodeBetweenLayers': String(options.layerSpacing ?? 90),
      'elk.spacing.componentComponent': String((options.nodeSpacing ?? 40) * 2),
      'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF',
      'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
      'elk.edgeRouting': 'SPLINES',
      'elk.padding': '[top=0,left=0,bottom=0,right=0]',
    },
    children: doc.components.map((c) => ({ id: c.id, ...(options.sizes?.[c.id] ?? size) })),
    edges: doc.connections
      .filter((c) => ids.has(c.from) && ids.has(c.to) && c.from !== c.to)
      .map((c) => ({ id: c.id, sources: [c.from], targets: [c.to] })),
  }
  const elk = await loadElk()
  const laidOut = await elk.layout(graph)
  const origin = options.origin ?? { x: 0, y: 0 }
  const positions: Record<string, Position> = {}
  for (const child of laidOut.children ?? []) {
    positions[child.id] = { x: Math.round(origin.x + (child.x ?? 0)), y: Math.round(origin.y + (child.y ?? 0)) }
  }
  return positions
}

/** Return a copy of the document with every component repositioned. */
export async function layoutDocument(doc: AalDocument, options: LayoutOptions = {}): Promise<AalDocument> {
  const positions = await computeLayout(doc, options)
  return {
    ...doc,
    components: doc.components.map((c) => (positions[c.id] ? { ...c, position: positions[c.id]! } : c)),
  }
}
