/**
 * How the services of one project interact, worked out from their documents:
 * Kafka topics by exact name, API calls by service name and path. Always derived,
 * never stored, so it cannot disagree with the services. Nothing is guessed: what
 * does not match is listed, and only the user can link it.
 */
import { serviceNode } from '../code/location'
import { readFlows, type AalComponent, type AalDocument, type AalFlow, type AalFlowStep } from '@artimus/aal-spec'
import { readIngest, readSchedules } from '../editor/provenance'

export interface ServiceInput {
  /** Architecture id. */
  id: string
  name: string
  aal: AalDocument
}

/** What the user linked by hand: an `Unmatched.key` → architecture id. */
export type ProjectLinks = Readonly<Record<string, string>>

export interface ProjectService {
  id: string
  name: string
  /** Its own databases, caches, workers, and timers. */
  parts: { id: string; name: string; type: string; note?: string }[]
  flows: AalFlow[]
}

/** Where in the code something happens. */
export interface Evidence {
  file?: string
  line?: number
  in?: string
}

export interface TopicEnd extends Evidence {
  service: string
  /** The consumer's path from here on; absent for a publisher or a link made by hand. */
  flow?: AalFlow
  /** Linked by hand. */
  linked?: true
}

export interface Topic {
  name: string
  /** `Kafka`. */
  broker?: string
  publishers: TopicEnd[]
  consumers: TopicEnd[]
}

export interface ServiceCall extends Evidence {
  from: string
  to: string
  /** `GET /api/products/{sku}`. */
  label: string
  /** The API it reaches in the other service. */
  flow?: AalFlow
}

export interface OutsideSystem {
  key: string
  name: string
  type: string
  usedBy: { service: string; label: string }[]
}

export interface Unmatched {
  key: string
  title: string
  detail: string
  /** False when linking to a service would not help. */
  linkable: boolean
}

export interface ProjectGraph {
  services: ProjectService[]
  topics: Topic[]
  calls: ServiceCall[]
  outside: OutsideSystem[]
  unmatched: Unmatched[]
  /** Links made by hand that are in use. */
  linked: { key: string; title: string; service: string }[]
  /** `serviceId componentId` → the service of this project it stands for. */
  references: ReadonlyMap<string, string>
  /** `serviceId componentId` → its name. */
  componentNames: ReadonlyMap<string, string>
}

const PUBLISH = /^publish (.+)$/
const CONSUME = /^consume (.+)$/
const HTTP = /^([A-Z]+) (\/\S*)$/
const BROKER = /^(event_stream|message_queue)$/
const CALLABLE = /^(service|api_gateway|worker|serverless_function|external_service|third_party_api)$/

/** `Order-Service` → `order`. The same rule the code reader uses. */
export function plainName(name: string): string {
  const flat = name.toLowerCase().replace(/[^a-z0-9]/g, '')
  const short = flat.replace(/(microservice|service|svc|server|app|api)$/, '')
  return short.length >= 2 ? short : flat
}

export const topicNode = (name: string): string => `topic:${name}`
export { serviceNode }
export const outsideNode = (key: string): string => `outside:${key}`
export const edgeId = (from: string, to: string): string => `${from} > ${to}`
const reference = (service: string, component: string): string => `${service} ${component}`

/** `GET /orders/{}` reaches `GET /orders/{id}`; a literal match beats a parameter. */
export function findApi(flows: readonly AalFlow[], label: string): AalFlow | undefined {
  const exact = flows.find((f) => f.kind === 'grpc' && f.name === label)
  if (exact) return exact
  const call = HTTP.exec(label)
  if (!call) return undefined
  const segments = (path: string) => path.split('?')[0]!.split('/').filter(Boolean)
  const isParameter = (s: string) => /[{<:]/.test(s)
  const wanted = segments(call[2]!)
  let best: { flow: AalFlow; score: number } | undefined
  for (const flow of flows) {
    if (flow.kind !== 'http' || !flow.path) continue
    if (flow.method && flow.method !== 'ANY' && call[1] !== 'ANY' && flow.method !== call[1]) continue
    const offered = segments(flow.path)
    if (offered.length !== wanted.length) continue
    let score = 0
    const fits = offered.every((s, i) => {
      if (s === wanted[i]) score += 2
      return s === wanted[i] || isParameter(s) || isParameter(wanted[i]!)
    })
    if (fits && (!best || score > best.score)) best = { flow, score }
  }
  return best?.flow
}

function isOutside(component: AalComponent): boolean {
  return component.metadata.outside === true
}

export function buildProjectGraph(inputs: readonly ServiceInput[], links: ProjectLinks = {}): ProjectGraph {
  const known = new Set(inputs.map((s) => s.id))
  const flowsOf = new Map(inputs.map((s) => [s.id, readFlows(s.aal)]))
  const nameOf = new Map(inputs.map((s) => [s.id, s.name]))
  const linkOf = (key: string): string | undefined => (links[key] && known.has(links[key]) ? links[key] : undefined)

  // Every name a service answers to: its own, and those of the programs inside it that offer something.
  const byName = new Map<string, Set<string>>()
  for (const s of inputs) {
    const entries = new Set(flowsOf.get(s.id)!.filter((f) => f.kind !== 'schedule').map((f) => f.entry))
    const names = [s.name, s.aal.system.name, ...s.aal.components.filter((c) => entries.has(c.id) && !isOutside(c)).map((c) => c.name)]
    for (const name of names) byName.set(plainName(name), (byName.get(plainName(name)) ?? new Set()).add(s.id))
  }

  const topics = new Map<string, Topic>()
  const topic = (name: string): Topic => {
    const existing = topics.get(name)
    if (existing) return existing
    const made: Topic = { name, publishers: [], consumers: [] }
    topics.set(name, made)
    return made
  }
  const addEnd = (ends: TopicEnd[], end: TopicEnd): void => {
    if (!ends.some((e) => e.service === end.service && e.file === end.file && e.line === end.line)) ends.push(end)
  }
  const calls: ServiceCall[] = []
  const outside = new Map<string, OutsideSystem>()
  const unmatched = new Map<string, Unmatched>()
  const linked = new Map<string, ProjectGraph['linked'][number]>()
  const references = new Map<string, string>()

  for (const s of inputs) {
    const fromCode = s.aal.components.some((c) => readIngest(c.metadata))
    const components = new Map(s.aal.components.map((c) => [c.id, c]))
    const flows = flowsOf.get(s.id)!

    /** The service a component stands for, or null when it belongs to nobody here. Undefined: it is the service's own. */
    const standsFor = (c: AalComponent): string | null | undefined => {
      if (fromCode ? !isOutside(c) : !CALLABLE.test(c.type)) return undefined
      const key = `service:${plainName(c.name)}`
      const byHand = linkOf(key)
      if (byHand) {
        if (byHand === s.id) return undefined
        linked.set(key, { key, title: c.name, service: byHand })
        return byHand
      }
      const candidates = [...(byName.get(plainName(c.name)) ?? [])]
      // In a hand-drawn design a box is only a reference when another service has its name.
      if (!fromCode && (candidates.length !== 1 || candidates[0] === s.id)) return undefined
      const others = candidates.filter((id) => id !== s.id)
      if (others.length === 1) return others[0]!
      unmatched.set(key, {
        key, title: c.name, linkable: true,
        detail: others.length > 1 ? `${others.map((id) => nameOf.get(id)).join(' and ')} both answer to this name.` : `Used by ${s.name}. No service in this project has this name.`,
      })
      return null
    }
    const target = new Map(s.aal.components.map((c) => [c.id, standsFor(c)]))
    for (const [id, to] of target) if (to) references.set(reference(s.id, id), to)

    // Calls and messages come from the paths, and from connections whose code no path reaches.
    const seen = [
      ...flows.flatMap((f) => f.steps),
      ...s.aal.connections.flatMap((k) =>
        readIngest(k.metadata)?.stale || !Array.isArray(k.metadata.calls) ? [] : (k.metadata.calls as unknown[]).flatMap((c) => {
          const call = c as Partial<AalFlowStep> | null
          return typeof call?.label === 'string' ? [{ from: k.from, to: k.to, label: call.label, ...(typeof call.file === 'string' ? { file: call.file } : {}), ...(typeof call.line === 'number' ? { line: call.line } : {}) }] : []
        })),
      // Hand-drawn connections have no code behind them.
      ...(fromCode ? [] : s.aal.connections.map((k) => ({ from: k.from, to: k.to, label: k.protocol ?? 'calls' }))),
    ] as AalFlowStep[]

    for (const step of seen) {
      const at: Evidence = { ...(step.file ? { file: step.file } : {}), ...(step.line ? { line: step.line } : {}), ...(step.in ? { in: step.in } : {}) }
      const to = components.get(step.to)
      const published = PUBLISH.exec(step.label)?.[1]
      if (published && to && BROKER.test(to.type)) {
        const t = topic(published)
        t.broker ??= to.name
        addEnd(t.publishers, { service: s.id, ...at })
        continue
      }
      const caller = target.get(step.from)
      if (caller && !target.get(step.to)) {
        // Drawn from the other side: the other service calls this one.
        addCall({ from: caller, to: s.id, label: step.label, ...at })
        continue
      }
      const callee = target.get(step.to)
      if (!to || callee === undefined) continue
      if (callee) {
        const flow = findApi(flowsOf.get(callee)!, step.label)
        addCall({ from: s.id, to: callee, label: step.label, ...at, ...(flow ? { flow } : {}) })
        if (!flow && HTTP.test(step.label) && flowsOf.get(callee)!.some((f) => f.kind === 'http')) {
          const key = `api:${callee}:${step.label}`
          unmatched.set(key, { key, title: step.label, linkable: false, detail: `${s.name} calls this on ${nameOf.get(callee)}, which has no such API.` })
        }
        continue
      }
      const key = plainName(to.name)
      const system = outside.get(key) ?? { key, name: to.name, type: to.type, usedBy: [] }
      outside.set(key, system)
      if (!system.usedBy.some((u) => u.service === s.id && u.label === step.label)) system.usedBy.push({ service: s.id, label: step.label })
    }

    for (const flow of flows) {
      const name = flow.kind === 'message' ? CONSUME.exec(flow.name)?.[1] : undefined
      if (name) addEnd(topic(name).consumers, { service: s.id, flow, ...(flow.file ? { file: flow.file } : {}), ...(flow.line ? { line: flow.line } : {}) })
    }
  }

  function addCall(call: ServiceCall): void {
    if (call.from === call.to) return
    const same = calls.find((c) => c.from === call.from && c.to === call.to && c.label === call.label)
    if (!same) calls.push(call)
    else if (!same.in && call.in) Object.assign(same, call)
  }

  for (const t of topics.values()) {
    for (const [ends, side, missing] of [[t.consumers, 'consumers', 'consumes'], [t.publishers, 'publishers', 'publishes']] as const) {
      if (ends.length > 0) continue
      const key = `topic:${side}:${t.name}`
      const byHand = linkOf(key)
      if (byHand) {
        ends.push({ service: byHand, linked: true })
        linked.set(key, { key, title: t.name, service: byHand })
      } else unmatched.set(key, { key, title: t.name, linkable: true, detail: `No service in this project ${missing} this topic.` })
    }
  }

  const services = inputs.map((s): ProjectService => {
    const flows = flowsOf.get(s.id)!
    const carriesTopics = new Set(flows.flatMap((f) => f.steps.filter((x) => PUBLISH.test(x.label)).map((x) => x.to)))
    const consumes = flows.some((f) => f.kind === 'message' && CONSUME.test(f.name))
    return {
      id: s.id,
      name: s.name,
      flows,
      parts: s.aal.components
        .filter((c) => !readIngest(c.metadata)?.stale && c.type !== 'client' && !isOutside(c) && !references.has(reference(s.id, c.id)))
        // The broker is drawn as its topics.
        .filter((c) => !BROKER.test(c.type) || !(carriesTopics.has(c.id) || (consumes && c.type === 'event_stream')))
        .map((c) => {
          const jobs = readSchedules(c.metadata)
          return { id: c.id, name: c.name, type: c.type, ...(jobs.length ? { note: jobs.length === 1 ? jobs[0]!.timing : `${jobs.length} jobs` } : {}) }
        }),
    }
  })
  return {
    services,
    topics: [...topics.values()].sort((a, b) => a.name.localeCompare(b.name)),
    calls,
    outside: [...outside.values()],
    unmatched: [...unmatched.values()],
    linked: [...linked.values()],
    references,
    componentNames: new Map(inputs.flatMap((s) => s.aal.components.map((c) => [reference(s.id, c.id), c.name] as const))),
  }
}

/** The service of this project that a component of `service` stands for. */
export function referencedService(graph: ProjectGraph, service: string, component: string): string | undefined {
  return graph.references.get(reference(service, component))
}

export interface PathStage {
  service: string
  flow: AalFlow
  /** What led here; absent for the start. */
  via?: { service: string; label: string; kind: 'topic' | 'call' }
}

export interface ProjectPath {
  stages: PathStage[]
  nodes: Set<string>
  edges: Set<string>
  /** What could not be followed, in plain words. */
  gaps: string[]
}

/** Everything that happens after an API is called or a job starts, across all services, nearest first. */
export function projectPath(graph: ProjectGraph, service: string, flow: AalFlow): ProjectPath {
  const path: ProjectPath = { stages: [], nodes: new Set([serviceNode(service)]), edges: new Set(), gaps: [] }
  const topics = new Map(graph.topics.map((t) => [t.name, t]))
  const outside = new Map(graph.outside.map((o) => [o.key, o]))
  const names = new Map(graph.services.map((s) => [s.id, s.name]))
  const entered = new Set<string>()
  const queue: PathStage[] = [{ service, flow }]
  const go = (from: string, to: string): void => {
    path.nodes.add(from).add(to)
    path.edges.add(edgeId(from, to))
  }
  while (queue.length > 0) {
    const stage = queue.shift()!
    const id = `${stage.service} ${stage.flow.id}`
    if (entered.has(id)) continue
    entered.add(id)
    path.stages.push(stage)
    for (const gap of stage.flow.gaps) {
      const text = `${names.get(stage.service)}: ${gap}`
      if (!path.gaps.includes(text)) path.gaps.push(text)
    }
    const here = serviceNode(stage.service)
    for (const step of stage.flow.steps) {
      const t = topics.get(PUBLISH.exec(step.label)?.[1] ?? '')
      if (t) {
        go(here, topicNode(t.name))
        for (const end of t.consumers) {
          go(topicNode(t.name), serviceNode(end.service))
          if (end.flow) queue.push({ service: end.service, flow: end.flow, via: { service: stage.service, label: t.name, kind: 'topic' } })
        }
        continue
      }
      const callee = referencedService(graph, stage.service, step.to)
      if (callee) {
        go(here, serviceNode(callee))
        const api = findApi(graph.services.find((s) => s.id === callee)!.flows, step.label)
        if (api) queue.push({ service: callee, flow: api, via: { service: stage.service, label: step.label, kind: 'call' } })
        continue
      }
      for (const system of outside.values())
        if (system.usedBy.some((u) => u.service === stage.service && u.label === step.label)) go(here, outsideNode(system.key))
    }
  }
  return path
}

export interface Neighbour {
  service: string
  name: string
  /** Topics this service publishes and the neighbour consumes. */
  consumes: string[]
  /** Topics the neighbour publishes and this service consumes. */
  publishes: string[]
  /** APIs of this service that the neighbour calls. */
  calls: ServiceCall[]
}

/** Services around one service, except those it already shows because it calls them. */
export function neighboursOf(graph: ProjectGraph, service: string): Neighbour[] {
  const found = new Map<string, Neighbour>()
  const neighbour = (id: string): Neighbour => {
    const existing = found.get(id)
    if (existing) return existing
    const made: Neighbour = { service: id, name: graph.services.find((s) => s.id === id)!.name, consumes: [], publishes: [], calls: [] }
    found.set(id, made)
    return made
  }
  for (const t of graph.topics) {
    const services = (ends: TopicEnd[]) => [...new Set(ends.map((e) => e.service))]
    const publishers = services(t.publishers)
    const consumers = services(t.consumers)
    if (publishers.includes(service)) for (const id of consumers) if (id !== service) neighbour(id).consumes.push(t.name)
    if (consumers.includes(service)) for (const id of publishers) if (id !== service) neighbour(id).publishes.push(t.name)
  }
  for (const call of graph.calls) if (call.to === service) neighbour(call.from).calls.push(call)
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name))
}
