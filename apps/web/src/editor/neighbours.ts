/**
 * The other services of the project, around the one that is open — like the names of
 * neighbouring countries on a map. View-only: the document never contains them.
 */
import { MarkerType, Position, type Edge } from '@xyflow/react'
import type { AalDocument, AalFlow } from '@artimus/aal-spec'
import { neighboursOf, referencedService, type Neighbour, type ProjectGraph } from '../project/project-graph'
import type { ComponentNode } from './aal-mapping'

const PREFIX = 'neighbour:'
const WIDTH = 210
const GAP = 24
const MARGIN = 130
const MAX_LINES = 4

function linesOf(n: Neighbour): string[] {
  const lines = [
    ...n.consumes.map((t) => `consumes ${t}`),
    ...n.publishes.map((t) => `publishes ${t}`),
    ...n.calls.map((c) => `calls ${c.flow?.name ?? c.label}`),
  ]
  return lines.length > MAX_LINES ? [...lines.slice(0, MAX_LINES - 1), `and ${lines.length - MAX_LINES + 1} more`] : lines
}

/** Does the selected API or job involve this neighbour? */
function onFlow(n: Neighbour, flow: AalFlow): boolean {
  const topics = flow.steps.flatMap((s) => (s.label.startsWith('publish ') ? [s.label.slice(8)] : []))
  return n.consumes.some((t) => topics.includes(t)) || n.publishes.some((t) => flow.name === `consume ${t}`) || n.calls.some((c) => c.flow?.id === flow.id)
}

export function withNeighbours(
  { nodes, edges }: { nodes: ComponentNode[]; edges: Edge[] },
  { graph, service, doc, flow, affected, open }: { graph: ProjectGraph; service: string; doc: AalDocument; flow: AalFlow | null; /** Services to light up instead of those on a flow. */ affected?: ReadonlySet<string>; open: (service: string) => void },
): { nodes: ComponentNode[]; edges: Edge[] } {
  const nameOf = new Map(graph.services.map((s) => [s.id, s.name]))
  const isLit = (n: Neighbour): boolean | undefined => (affected ? affected.has(n.service) : flow ? onFlow(n, flow) : undefined)
  const drawnAs = new Map<string, string>()
  const own = nodes.map((node) => {
    const other = referencedService(graph, service, node.id)
    if (!other) return node
    drawnAs.set(other, node.id)
    return { ...node, data: { ...node.data, neighbour: { name: nameOf.get(other)!, open: () => open(other) } } }
  })
  if (nodes.length === 0) return { nodes: own, edges }

  const broker = doc.components.find((c) => c.type === 'event_stream') ?? doc.components.find((c) => c.type === 'message_queue')
  const around = neighboursOf(graph, service).filter((n) => !drawnAs.has(n.service))
  const xs = nodes.map((n) => n.position.x)
  const ys = nodes.map((n) => n.position.y)
  const right = Math.max(...nodes.map((n) => n.position.x + (n.measured?.width ?? 200))) + MARGIN
  const left = Math.min(...xs) - MARGIN - WIDTH
  const middle = (Math.min(...ys) + Math.max(...nodes.map((n) => n.position.y + (n.measured?.height ?? 56)))) / 2

  // They stand on the side the messages are on, so lines do not cross the design.
  const onRight = broker !== undefined && (nodes.find((n) => n.id === broker.id)?.position.x ?? 0) + 100 > (left + WIDTH + right) / 2
  const place = (services: Neighbour[]): ComponentNode[] => {
    const boxes = services.map((n) => ({ n, lines: linesOf(n) })).map((b) => ({ ...b, height: 38 + b.lines.length * 16 }))
    let y = middle - (boxes.reduce((sum, b) => sum + b.height + GAP, 0) - GAP) / 2
    return boxes.map(({ n, lines, height }): ComponentNode => {
      const position = { x: onRight ? right : left, y }
      y += height + GAP
      return {
        id: PREFIX + n.service,
        type: 'component',
        position,
        width: WIDTH,
        height,
        // Known sizes and handles: these boxes are never in the editor's own state.
        measured: { width: WIDTH, height },
        handles: [
          { type: 'target', position: Position.Left, x: 0, y: height / 2 },
          { type: 'source', position: Position.Right, x: WIDTH, y: height / 2 },
        ],
        draggable: false,
        selectable: false,
        deletable: false,
        connectable: false,
        focusable: false,
        data: { name: n.name, type: 'service', neighbour: { name: n.name, lines, open: () => open(n.service) }, ...(isLit(n) === undefined ? {} : { path: isLit(n) ? 'on' : 'off' }) },
      }
    })
  }
  const ghosts = place(around)

  /** Drawn from the left box to the right one; the arrows say who sends to whom. */
  const line = (id: string, ghost: string, own: string, toGhost: boolean, toOwn: boolean, lit: boolean | undefined): Edge => {
    const color = lit ? 'var(--color-accent)' : 'var(--color-subtle)'
    const marker = { type: MarkerType.ArrowClosed, width: 14, height: 14, color }
    return {
      id: PREFIX + id, source: onRight ? own : ghost, target: onRight ? ghost : own, selectable: false, deletable: false, focusable: false, reconnectable: false,
      ...((onRight ? toGhost : toOwn) ? { markerEnd: marker } : {}),
      ...((onRight ? toOwn : toGhost) ? { markerStart: { ...marker, orient: 'auto-start-reverse' } } : {}),
      style: { stroke: color, strokeWidth: lit ? 2.5 : 1.2, strokeDasharray: '3 5', opacity: lit === false ? 0.12 : lit ? 1 : 0.7 },
    }
  }
  const drawn = new Set(nodes.map((n) => n.id))
  const lines = around.flatMap((n): Edge[] => {
    const lit = isLit(n)
    const ghost = PREFIX + n.service
    const entries = new Set(n.calls.flatMap((c) => (c.flow && drawn.has(c.flow.entry) ? [c.flow.entry] : [])))
    return [
      ...(broker && n.consumes.length + n.publishes.length > 0 ? [line(`${n.service}:events`, ghost, broker.id, n.consumes.length > 0, n.publishes.length > 0, lit)] : []),
      ...[...entries].map((entry) => line(`${n.service}:${entry}`, ghost, entry, false, true, lit)),
    ]
  })
  return { nodes: [...own, ...ghosts], edges: [...edges, ...lines] }
}
