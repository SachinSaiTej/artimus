/** Building and showing request types: "Place order", its share of the traffic, and its path. */
import type { AalDocument, AalFlow, AalRequestType } from '@artimus/aal-spec'
import { flowPath, type FlowPath } from './flow-path'

const PUBLISHES = /^publish (.+)$/
const CONSUMES = /^consume (.+)$/

/** The connections an API uses, and those of the messages it sets off when they are handled in the same design. */
export function connectionsOf(doc: AalDocument, flow: AalFlow, flows: AalFlow[]): string[] {
  const seen = new Set([flow.id])
  const connections = new Set<string>()
  const queue = [flow]
  for (let next = queue.pop(); next; next = queue.pop()) {
    for (const id of flowPath(doc, next).connections) connections.add(id)
    const topics = new Set(next.steps.flatMap((s) => PUBLISHES.exec(s.label)?.[1] ?? []))
    for (const other of flows) {
      const topic = other.kind === 'message' ? CONSUMES.exec(other.name)?.[1] : undefined
      if (topic === undefined || !topics.has(topic) || seen.has(other.id)) continue
      seen.add(other.id)
      queue.push(other)
    }
  }
  return doc.connections.filter((c) => connections.has(c.id)).map((c) => c.id)
}

export interface ReachableConnection {
  id: string
  /** Steps from where traffic enters. */
  depth: number
}

/** Connections in the order a request meets them. */
export function reachableConnections(doc: AalDocument, entry: string | null): ReachableConnection[] {
  const out: ReachableConnection[] = []
  const seen = new Set<string>()
  const visit = (component: string, depth: number) => {
    if (seen.has(component)) return
    seen.add(component)
    for (const c of doc.connections) {
      if (c.from !== component) continue
      out.push({ id: c.id, depth })
      visit(c.to, depth + 1)
    }
  }
  if (entry) visit(entry, 0)
  return out
}

/** As much traffic as an average type has now, so adding one does not upset the rest. */
export function nextShare(types: AalRequestType[]): number {
  if (types.length === 0) return 100
  return Math.round(types.reduce((sum, t) => sum + t.share, 0) / types.length) || 1
}

export function shareOf(type: AalRequestType, types: AalRequestType[]): number {
  const total = types.reduce((sum, t) => sum + t.share, 0)
  return total > 0 ? type.share / total : 0
}

export function typePath(doc: AalDocument, type: AalRequestType): FlowPath {
  const connections = new Set(type.connectionIds)
  return { connections, components: new Set(doc.connections.filter((c) => connections.has(c.id)).flatMap((c) => [c.from, c.to])) }
}
