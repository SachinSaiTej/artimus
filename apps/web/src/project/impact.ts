/**
 * What depends on a component, a class, or a method: the way back from it to every
 * API, message, and job that uses it, and from there into the other services of the
 * project. Follows only calls and topics the code reader found, and says where it
 * could not follow. A design without code is followed along its connections.
 */
import type { AalDocument, AalFlow } from '@artimus/aal-spec'
import { codeOf, codeServices, indexOf, type CodeIndex, type MethodRef } from '../code/code-graph'
import { flowPath } from '../editor/flow-path'
import { edgeId, referencedService, serviceNode, topicNode, type ProjectGraph, type ServiceInput } from './project-graph'

export interface ImpactTarget {
  /** Architecture id. */
  service: string
  component: string
  unit?: string
  method?: string
}

export interface AffectedFlow {
  service: string
  flow: AalFlow
  /** Why, in plain words: `uses order-db`, `receives order.placed from order-service`. */
  why: string
  /** Only one of several possible implementations leads here. */
  possible: boolean
  /** Notices only later, because it receives a message that an affected path sends. */
  later: boolean
}

export interface Impact {
  /** `order-db`, `OrderService.place()`. */
  title: string
  flows: AffectedFlow[]
  /** Other services with something affected. */
  services: Set<string>
  /** The same in the project view: its boxes and lines. */
  projectNodes: Set<string>
  projectEdges: Set<string>
  /** Affected parts of the design on screen, and the connections that lead to the target. */
  components: Set<string>
  connections: Set<string>
  /** Named instead of flows when the design was drawn by hand. */
  parts: string[]
  /** Methods that end up calling the one that changes. */
  methods: MethodRef[]
  /** Why there may be more. */
  notes: string[]
}

const BROKER = /^(event_stream|message_queue)$/
const PUBLISH = /^publish (.+)$/
const flowKey = (service: string, flow: AalFlow): string => `${service} ${flow.id}`

export function impactOf(inputs: readonly ServiceInput[], graph: ProjectGraph, target: ImpactTarget, /** The design on screen, when that is another one. */ shown: string = target.service): Impact | null {
  const input = inputs.find((s) => s.id === target.service)
  const component = input?.aal.components.find((c) => c.id === target.component)
  if (!input || !component) return null
  const search = new Search(inputs, graph)
  const impact: Impact = { title: component.name, flows: [], services: new Set(), projectNodes: search.nodes, projectEdges: search.edges, components: new Set(shown === input.id ? [component.id] : []), connections: new Set(), parts: [], methods: [], notes: [] }

  if (target.unit) {
    const code = codeOf(input.aal, component.id)
    const index = code && indexOf(code)
    const unit = index?.units.get(target.unit)
    const method = unit?.methods.find((m) => m.id === target.method)
    if (!index || !unit || (target.method && !method)) return null
    impact.title = method ? `${unit.name}.${method.name}()` : unit.name
    const reached = methodsReaching(input.aal, index, method ? [method.id] : methodsOfUnit(index, unit.id), method ? undefined : unit.name)
    impact.methods = [...reached.values()].filter((r) => r.ref.unit !== unit || (method && r.ref.method !== method)).map((r) => r.ref)
    for (const flow of search.flowsOf(target.service)) {
      const entry = flow.handler && codeOf(input.aal, flow.handler.component)
      const hit = entry && reached.get(methodKey(entry.components[0]!, flow.handler!.method))
      if (hit) search.add({ service: target.service, flow, why: hit.ref.method.id === target.method || hit.ref.unit === unit ? 'handled here' : `runs ${impact.title}`, possible: hit.possible })
    }
    const unread = [...index.methods.values()].reduce((n, r) => n + r.method.calls.filter((c) => c.gap).length, 0)
    if (unread > 0) impact.notes.push(`${unread} ${unread === 1 ? 'call' : 'calls'} in this service could not be followed, so more may depend on it.`)
  } else {
    const other = referencedService(graph, target.service, component.id)
    const owner = other ?? (codeOf(input.aal, component.id)?.components[0] === component.id && search.flowsOf(input.id).every((f) => f.entry === component.id || codeOf(input.aal, component.id)!.components.includes(f.entry)) ? input.id : undefined)
    if (owner) {
      // The whole service: everything it offers, and whoever calls it even where the API is not known.
      for (const flow of search.flowsOf(owner)) search.add({ service: owner, flow, why: 'part of it', possible: false })
      for (const call of graph.calls) if (call.to === owner) search.addCallers(call.from, owner, call.label)
    } else {
      for (const flow of search.flowsOf(input.id)) if (component.type !== 'client' && flowPath(input.aal, flow).components.has(component.id)) search.add({ service: input.id, flow, why: flow.entry === component.id ? 'handled here' : `uses ${component.name}`, possible: false })
      if (BROKER.test(component.type)) search.addTopicsOf(input.id, component.name)
      // The same outside system, used by another service.
      const labels = new Set(search.flowsOf(input.id).flatMap((f) => f.steps.filter((s) => s.to === component.id).map((s) => s.label)))
      for (const system of graph.outside)
        if (system.usedBy.some((u) => u.service === input.id && labels.has(u.label)))
          for (const u of system.usedBy) if (u.service !== input.id) search.addUsers(u.service, u.label, system.name)
    }
  }
  search.follow()
  impact.flows = [...search.found.values()].sort((a, b) => Number(a.later) - Number(b.later))
  search.nodes.add(serviceNode(input.id))
  for (const f of impact.flows) if (f.service !== shown) impact.services.add(f.service)
  if (shown !== input.id) impact.services.add(input.id)
  const gaps = new Set(impact.flows.filter((f) => f.flow.gaps.length > 0).map((f) => f.service))
  if (gaps.size > 0) impact.notes.push('Some of these paths contain calls that could not be followed.')

  const hasCode = search.flowsOf(input.id).length > 0
  const onScreen = inputs.find((s) => s.id === shown)
  if (shown !== input.id && onScreen) {
    const stands = onScreen.aal.components.filter((c) => referencedService(graph, shown, c.id) === input.id).map((c) => c.id)
    for (const id of stands) impact.components.add(id)
    wayTo(shown, onScreen.aal, stands, impact)
  } else if (hasCode) wayTo(input.id, input.aal, [target.component], impact)
  else if (!target.unit) {
    walkBack(input.aal, component.id, impact)
    impact.parts = input.aal.components.filter((c) => c.id !== component.id && impact.components.has(c.id)).map((c) => c.name)
  }
  return impact
}

/** Collects affected flows, then follows each into the services that call it or receive its messages. */
class Search {
  readonly found = new Map<string, AffectedFlow>()
  /** Boxes and lines of the project view that were followed. */
  readonly nodes = new Set<string>()
  readonly edges = new Set<string>()
  private readonly queue: AffectedFlow[] = []
  private readonly names: Map<string, string>
  private readonly graph: ProjectGraph

  constructor(inputs: readonly ServiceInput[], graph: ProjectGraph) {
    this.graph = graph
    this.names = new Map(inputs.map((s) => [s.id, s.name]))
  }

  flowsOf(service: string): AalFlow[] {
    return this.graph.services.find((s) => s.id === service)?.flows ?? []
  }

  private went(...nodes: string[]): void {
    nodes.forEach((n, i) => {
      this.nodes.add(n)
      if (i > 0) this.edges.add(edgeId(nodes[i - 1]!, n))
    })
  }

  add(entry: Omit<AffectedFlow, 'later'> & { later?: boolean }): void {
    const found = { later: false, ...entry }
    const key = flowKey(found.service, found.flow)
    const known = this.found.get(key)
    this.nodes.add(serviceNode(found.service))
    const weight = (f: AffectedFlow): number => (f.later ? 2 : 0) + (f.possible ? 1 : 0)
    if (known && weight(known) <= weight(found)) return
    this.found.set(key, found)
    this.queue.push(found)
  }

  addCallers(service: string, callee: string, label: string, possible = false, later = false): void {
    for (const flow of this.flowsOf(service))
      if (flow.steps.some((s) => s.label === label && referencedService(this.graph, service, s.to) === callee)) {
        this.went(serviceNode(service), serviceNode(callee))
        this.add({ service, flow, why: `calls ${label} of ${this.names.get(callee)}`, possible, later })
      }
  }

  addUsers(service: string, label: string, name: string): void {
    for (const flow of this.flowsOf(service)) if (flow.steps.some((s) => s.label === label)) this.add({ service, flow, why: `uses ${name}`, possible: false })
  }

  /** Everyone who sends or receives through the broker this service uses. */
  addTopicsOf(service: string, broker: string): void {
    for (const topic of this.graph.topics) {
      if (![...topic.publishers, ...topic.consumers].some((e) => e.service === service)) continue
      for (const end of topic.publishers) this.went(serviceNode(end.service), topicNode(topic.name))
      for (const end of topic.consumers) {
        this.went(topicNode(topic.name), serviceNode(end.service))
        if (end.flow) this.add({ service: end.service, flow: end.flow, why: `receives ${topic.name} through ${broker}`, possible: false })
      }
      for (const end of topic.publishers) for (const flow of this.flowsOf(end.service)) if (flow.steps.some((s) => s.label === `publish ${topic.name}`)) this.add({ service: end.service, flow, why: `publishes ${topic.name} through ${broker}`, possible: false })
    }
  }

  follow(): void {
    while (this.queue.length > 0) {
      const { service, flow, possible, later } = this.queue.shift()!
      for (const call of this.graph.calls) if (call.to === service && call.flow?.id === flow.id) this.addCallers(call.from, service, call.label, possible, later)
      for (const step of flow.steps) {
        const topic = this.graph.topics.find((t) => t.name === PUBLISH.exec(step.label)?.[1])
        for (const end of topic?.consumers ?? []) {
          this.went(serviceNode(service), topicNode(topic!.name), serviceNode(end.service))
          if (end.flow) this.add({ service: end.service, flow: end.flow, why: `receives ${topic!.name} from ${this.names.get(service)}`, possible, later: true })
        }
      }
    }
  }
}

const methodKey = (component: string, method: string): string => `${component} ${method}`

/** Its own methods, and those of the classes that extend it. */
function methodsOfUnit(index: CodeIndex, unit: string): string[] {
  const units = new Set([unit])
  for (const id of units) for (const u of index.service.units) if (u.bases?.some((b) => b.unit === id)) units.add(u.id)
  return [...units].flatMap((id) => index.units.get(id)!.methods.map((m) => m.id))
}

/** Every method that ends up in one of `start`, also from other services of the same design. */
function methodsReaching(doc: AalDocument, index: CodeIndex, start: string[], className?: string): Map<string, { ref: MethodRef; possible: boolean }> {
  const indexes = codeServices(doc).map(indexOf)
  const reached = new Map<string, { ref: MethodRef; possible: boolean }>()
  const queue: { index: CodeIndex; ref: MethodRef; possible: boolean }[] = []
  const visit = (at: CodeIndex, ref: MethodRef, possible: boolean): void => {
    const key = methodKey(at.service.components[0]!, ref.method.id)
    const known = reached.get(key)
    if (known && (!known.possible || possible)) return
    reached.set(key, { ref, possible })
    queue.push({ index: at, ref, possible })
  }
  for (const id of start) visit(index, index.methods.get(id)!, false)
  if (className) {
    // A class that only holds data is used by naming it.
    const words = (type: string | undefined): string[] => type?.split(/[^\p{L}\p{N}_$]+/u) ?? []
    for (const ref of index.methods.values()) if ([...ref.method.params.map((p) => p.type), ref.method.returns].some((t) => words(t).includes(className))) visit(index, ref, false)
  }
  while (queue.length > 0) {
    const { index: at, ref, possible } = queue.shift()!
    for (const caller of at.callers.get(ref.method.id) ?? []) visit(at, caller, possible || caller.oneOf)
    for (const other of indexes)
      for (const caller of other.methods.values())
        if (caller.method.calls.some((c) => c.reach?.next?.some((n) => n.method === ref.method.id && at.service.components.includes(n.component)))) visit(other, caller, possible)
  }
  return reached
}

/** Lights up only the part of each affected path that leads to the component. */
function wayTo(home: string, doc: AalDocument, targets: string[], impact: Impact): void {
  const own = new Set(doc.components.map((c) => c.id))
  for (const { service, flow, later } of impact.flows) {
    if (service !== home || later || !own.has(flow.entry)) continue
    const path = flowPath(doc, flow)
    const ends = targets.filter((id) => path.components.has(id))
    const wanted = new Set(ends.length > 0 ? ends : [flow.entry])
    const links = doc.connections.filter((k) => path.connections.has(k.id))
    for (const id of wanted) for (const k of links) if (k.to === id) wanted.add(k.from)
    for (const id of wanted) impact.components.add(id)
    for (const k of links) if (wanted.has(k.from) && wanted.has(k.to)) impact.connections.add(k.id)
  }
}

/** Whoever calls it, and whoever receives what it sends through a queue. */
function walkBack(doc: AalDocument, start: string, impact: Impact): void {
  const types = new Map(doc.components.map((c) => [c.id, c.type]))
  const isBroker = (id: string): boolean => BROKER.test(types.get(id) ?? '')
  const seen = new Set([start])
  const queue = [start]
  const go = (to: string, connection: string): void => {
    impact.connections.add(connection)
    impact.components.add(to)
    if (!seen.has(to)) queue.push(to)
    seen.add(to)
  }
  while (queue.length > 0) {
    const id = queue.shift()!
    // A queue on the way only hands on; its other senders notice nothing.
    const passing = isBroker(id) && id !== start
    for (const k of doc.connections) {
      if (k.to === id && !passing && !isBroker(k.from)) go(k.from, k.id)
      if (k.from === id && (isBroker(id) || isBroker(k.to) || k.type === 'replication')) go(k.to, k.id)
    }
  }
}
