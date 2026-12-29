/** Which boxes and lines the project view draws, for the services the user selected. */
import { edgeId, outsideNode, serviceNode, topicNode, type OutsideSystem, type ProjectGraph, type ProjectService, type Topic } from './project-graph'

export type ViewNode =
  /** `faded`: not selected, shown by name because it talks to a selected service. */
  | { id: string; kind: 'service'; service: ProjectService; faded: boolean }
  | { id: string; kind: 'topic'; topic: Topic }
  | { id: string; kind: 'outside'; system: OutsideSystem }

export interface ViewEdge {
  id: string
  from: string
  to: string
  kind: 'event' | 'call'
  /** For calls between services: the APIs called. */
  labels: string[]
}

export interface VisibleGraph {
  nodes: ViewNode[]
  edges: ViewEdge[]
}

export function visibleGraph(graph: ProjectGraph, hidden: ReadonlySet<string>, neighbours: boolean): VisibleGraph {
  const everything = !graph.services.some((s) => hidden.has(s.id))
  const selected = (id: string): boolean => !hidden.has(id)
  const around = everything || neighbours
  const drawn = new Set(graph.services.filter((s) => selected(s.id)).map((s) => s.id))
  const edges = new Map<string, ViewEdge>()
  const connect = (from: string, to: string, kind: ViewEdge['kind'], label?: string): void => {
    const id = edgeId(from, to)
    const edge = edges.get(id) ?? { id, from, to, kind, labels: [] }
    edges.set(id, edge)
    if (label && !edge.labels.includes(label)) edge.labels.push(label)
  }

  const topics = graph.topics.filter((t) => {
    const publishes = t.publishers.some((e) => selected(e.service))
    const consumes = t.consumers.some((e) => selected(e.service))
    return around ? publishes || consumes : publishes && consumes
  })
  for (const t of topics) {
    for (const end of t.publishers) if (around || selected(end.service)) (drawn.add(end.service), connect(serviceNode(end.service), topicNode(t.name), 'event'))
    for (const end of t.consumers) if (around || selected(end.service)) (drawn.add(end.service), connect(topicNode(t.name), serviceNode(end.service), 'event'))
  }
  for (const call of graph.calls) {
    const ends = [call.from, call.to].filter(selected).length
    if (ends === 0 || (ends === 1 && !around)) continue
    drawn.add(call.from).add(call.to)
    connect(serviceNode(call.from), serviceNode(call.to), 'call', call.label)
  }
  const outside = around ? graph.outside.filter((o) => o.usedBy.some((u) => selected(u.service))) : []
  for (const o of outside) for (const u of o.usedBy) if (selected(u.service)) connect(serviceNode(u.service), outsideNode(o.key), 'call')

  return {
    nodes: [
      ...graph.services.filter((s) => drawn.has(s.id)).map((service): ViewNode => ({ id: serviceNode(service.id), kind: 'service', service, faded: !selected(service.id) })),
      ...topics.map((topic): ViewNode => ({ id: topicNode(topic.name), kind: 'topic', topic })),
      ...outside.map((system): ViewNode => ({ id: outsideNode(system.key), kind: 'outside', system })),
    ],
    edges: [...edges.values()],
  }
}

export const PART_HEIGHT = 24
const width = (name: string, perLetter: number, around: number): number => Math.max(150, Math.round(name.length * perLetter + around))

export function nodeSize(node: ViewNode, expanded: boolean): { width: number; height: number } {
  if (node.kind === 'topic') return { width: width(node.topic.name, 7.4, 56), height: 42 }
  if (node.kind === 'outside') return { width: width(node.system.name, 7.6, 60), height: 52 }
  if (node.faded) return { width: width(node.service.name, 7.6, 34), height: 40 }
  const open = expanded && node.service.parts.length > 0
  return {
    width: Math.max(212, width(node.service.name, 8, 90), ...(open ? node.service.parts.map((p) => width(p.name + (p.note ?? ''), 7, 64)) : [])),
    height: 62 + (open ? node.service.parts.length * PART_HEIGHT + 12 : 0),
  }
}

/** A box and everything one line away from it. */
export function around(edges: readonly ViewEdge[], id: string): { nodes: Set<string>; edges: Set<string> } {
  const touching = edges.filter((e) => e.from === id || e.to === id)
  return { nodes: new Set([id, ...touching.flatMap((e) => [e.from, e.to])]), edges: new Set(touching.map((e) => e.id)) }
}

interface Box {
  position: { x: number; y: number }
  width?: number
  height?: number
}

/** The sides that face each other, so that a line does not run through its own boxes. */
export function facingSides(from: Box, to: Box): { sourceHandle: string; targetHandle: string } {
  const sides = (a: string, b: string) => ({ sourceHandle: `from-${a}`, targetHandle: `to-${b}` })
  if (to.position.y >= from.position.y + (from.height ?? 0)) return sides('bottom', 'top')
  if (from.position.y >= to.position.y + (to.height ?? 0)) return sides('top', 'bottom')
  return to.position.x > from.position.x ? sides('right', 'left') : sides('left', 'right')
}
