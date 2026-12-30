/**
 * Turns a selected API path into what the canvas shows: components on the path
 * stand out, their connections light up, everything else dims. View-only; the
 * document and saved positions never change.
 */
import { flowMembers, type AalDocument, type AalFlow } from '@artimus/aal-spec'
import type { Edge } from '@xyflow/react'
import type { ComponentNode } from './aal-mapping'

export interface FlowPath {
  components: Set<string>
  connections: Set<string>
}

/** Components and connections a flow uses, including the client or queue it starts from. */
export function flowPath(doc: AalDocument, flow: AalFlow): FlowPath {
  const { components, pairs } = flowMembers(flow)
  const connections = new Set(doc.connections.filter((c) => pairs.has(`${c.from}>${c.to}`)).map((c) => c.id))
  // What starts it is not a step: the client that sends a request, the queue that delivers a message.
  const starts = flow.kind === 'message' ? /^(event_stream|message_queue)$/ : flow.kind === 'schedule' ? null : /^client$/
  if (starts) {
    const sources = new Set(doc.components.filter((c) => starts.test(c.type)).map((c) => c.id))
    for (const c of doc.connections) {
      if (c.to !== flow.entry || !sources.has(c.from)) continue
      connections.add(c.id)
      components.add(c.from)
    }
  }
  return { components, connections }
}

export function highlightNodes(nodes: ComponentNode[], path: FlowPath | null): ComponentNode[] {
  if (!path) return nodes
  return nodes.map((n) => {
    if (n.data.place) return n
    const on = path.components.has(n.id)
    return { ...n, data: { ...n.data, path: on ? 'on' : 'off' }, ...(on ? { zIndex: 10 } : {}) }
  })
}

export function highlightEdges(edges: Edge[], path: FlowPath | null): Edge[] {
  if (!path) return edges
  return edges.map((e) =>
    path.connections.has(e.id)
      ? { ...e, animated: true, zIndex: 9, className: 'on-path', style: { ...e.style, stroke: 'var(--color-accent)', strokeWidth: 3 } }
      : { ...e, animated: false, className: 'off-path', style: { ...e.style, opacity: 0.12 } },
  )
}

/** Case-insensitive match on the API name, its services, or the code it touches. */
export function filterFlows(flows: AalFlow[], query: string, nameOf: (id: string) => string): AalFlow[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length === 0) return flows
  return flows.filter((f) => {
    const text = [f.name, f.timing ?? '', f.kind, nameOf(f.entry), ...f.steps.flatMap((s) => [nameOf(s.from), nameOf(s.to), s.label])].join(' ').toLowerCase()
    return words.every((w) => text.includes(w))
  })
}
