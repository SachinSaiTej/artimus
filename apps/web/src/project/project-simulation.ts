/**
 * Simulates all services of a project together. Follows each request path by path,
 * the way the project view does: an API into the APIs it calls, a message into
 * everyone who consumes it. That way an order may come back to the service it started
 * in, which a simulation of boxes and lines would have to cut off. The load of all
 * paths is added up per component; what a load does to a component is worked out by
 * the same formula as for a single design. Reads the designs, never changes them.
 */
import { getComponentTypeDef, type AalComponent, type AalFlow } from '@artimus/aal-spec'
import { buildGraph, componentMetrics, topologicalOrder, type CompiledGraph, type ComponentMetrics, type ComponentStatus, type SimEdge } from '@artimus/simulation-engine'
import { pickDefaultEntry } from '../editor/sim-view'
import { edgeId, findApi, outsideNode, plainName, projectPath, referencedService, serviceNode, topicNode, type ProjectGraph, type ServiceInput, type Topic } from './project-graph'

/** A service drawn by hand has no APIs: all its traffic is one kind of request. */
export const ALL_REQUESTS = '*'

export interface TrafficEntry {
  service: string
  flow: string
  ratePerSec: number
}

export interface EntryResult extends TrafficEntry {
  name: string
  throughputRps: number
  /** Until the caller has its answer; null when something on the way is overloaded. */
  latencyMs: number | null
  /** Until everything it set off is done, messages included. */
  doneMs: number | null
  /** Why every request fails, in plain words. */
  failure?: string
}

export interface PartResult {
  key: string
  metrics: ComponentMetrics
  /** Capacity or latency is still the default of its type. */
  assumed: boolean
}

export type ServiceStatus = ComponentStatus | 'down' | 'idle'

export interface ServiceResult {
  status: ServiceStatus
  /** Its busiest part. */
  busiest?: ComponentMetrics
  parts: PartResult[]
}

export interface ProjectSimulation {
  entries: EntryResult[]
  services: Map<string, ServiceResult>
  /** Brokers and outside systems, used by several services. */
  shared: PartResult[]
  /** Messages per second. */
  topics: Map<string, number>
  /** Messages nobody takes, because the service that would is down. */
  waiting: { topic: string; service: string; ratePerSec: number }[]
  /** Boxes and lines of the project view that carry traffic. */
  nodes: Set<string>
  edges: Set<string>
  /** How many of the parts in use still have default numbers. */
  assumed: number
  /** What was left out, in plain words. */
  notes: string[]
}

const PUBLISH = /^publish (.+)$/
const PLAIN_EDGE: Pick<SimEdge, 'type' | 'callsPerRequest' | 'optional'> = { type: 'synchronous', callsPerRequest: 1, optional: false }
/** Paths that branch more than this are cut, and that is said. */
const MAX_VISITS = 5000

/** One use of a component by one path. */
interface Visit {
  part: string
  calls: { to: Visit; waits: boolean; networkMs: number }[]
}

interface Service extends ServiceInput {
  graph: CompiledGraph
  components: Map<string, AalComponent>
  flows: AalFlow[]
}

/** `shares`: how often a message is sent when it could be, 0–1 per topic. A payment either completes or fails. */
export function simulateProject(inputs: readonly ServiceInput[], graph: ProjectGraph, traffic: readonly TrafficEntry[], down: ReadonlySet<string> = new Set(), shares: Readonly<Record<string, number>> = {}): ProjectSimulation {
  const run = new Run(inputs, graph, down, shares)
  return run.results(
    traffic.flatMap((entry) => {
      const flow = run.flow(entry.service, entry.flow)
      return flow ? [{ entry, flow, unit: run.enter(entry.service, flow, entry.ratePerSec) }] : []
    }),
  )
}

/** What traffic can enter through: APIs, or the whole service when it was drawn by hand. */
export function entryPoints(inputs: readonly ServiceInput[], graph: ProjectGraph): { service: string; name: string; flows: { id: string; name: string }[] }[] {
  return graph.services.flatMap((s) => {
    const flows = s.flows.filter((f) => f.kind === 'http' || f.kind === 'grpc').map((f) => ({ id: f.id, name: f.name }))
    if (flows.length > 0) return [{ service: s.id, name: s.name, flows }]
    if (s.flows.length > 0 || !inputs.find((i) => i.id === s.id)?.aal.components.length) return []
    return [{ service: s.id, name: s.name, flows: [{ id: ALL_REQUESTS, name: 'All requests' }] }]
  })
}

/** The entry that sets off the most. */
export function busiestEntry(inputs: readonly ServiceInput[], graph: ProjectGraph): { service: string; flow: string } | null {
  let best: { service: string; flow: string; size: number } | null = null
  for (const { service, flows } of entryPoints(inputs, graph)) {
    for (const { id } of flows) {
      const flow = graph.services.find((s) => s.id === service)!.flows.find((f) => f.id === id)
      const size = flow ? projectPath(graph, service, flow).stages.length : 0
      if (!best || size > best.size) best = { service, flow: id, size }
    }
  }
  return best && { service: best.service, flow: best.flow }
}

function hasDefaults(c: AalComponent): boolean {
  const usual = getComponentTypeDef(c.type)?.defaultConfig
  const same = (key: 'capacityRps' | 'processingLatencyMs') => usual?.[key] !== undefined && (c.config[key] === undefined || c.config[key] === usual[key])
  return same('capacityRps') || same('processingLatencyMs')
}

/** What one request on a path does by itself, up to the messages it sends. Everything per request. */
interface Unit {
  visit: Visit
  loads: Map<string, number>
  /** Messages it sends, and through which broker. */
  sends: Map<string, { times: number; broker: string; from: string[] }>
  went: [string, string][]
  failure?: string
}

const plus = (map: Map<string, number>, key: string, value: number): void => void map.set(key, (map.get(key) ?? 0) + value)

class Run {
  private readonly services: Map<string, Service>
  private readonly project: ProjectGraph
  private readonly down: ReadonlySet<string>
  private readonly shares: Readonly<Record<string, number>>
  private readonly units = new Map<string, Unit>()
  private readonly components = new Map<string, { component: AalComponent; service: string | null }>()
  private readonly loads = new Map<string, number>()
  private readonly topicRates = new Map<string, number>()
  private readonly waiting = new Map<string, { topic: string; service: string; ratePerSec: number }>()
  private readonly nodes = new Set<string>()
  private readonly edges = new Set<string>()
  private readonly notes = new Set<string>()
  private visits = 0

  constructor(inputs: readonly ServiceInput[], graph: ProjectGraph, down: ReadonlySet<string>, shares: Readonly<Record<string, number>>) {
    this.project = graph
    this.down = down
    this.shares = shares
    this.services = new Map(inputs.map((s) => [s.id, { ...s, graph: buildGraph(s.aal), components: new Map(s.aal.components.map((c) => [c.id, c])), flows: graph.services.find((g) => g.id === s.id)?.flows ?? [] }]))
  }

  flow(service: string, id: string): AalFlow | undefined {
    const s = this.services.get(service)
    return id === ALL_REQUESTS ? s && wholeService(s) : s?.flows.find((f) => f.id === id)
  }

  /** Adds the load of one kind of request, and of everything it leads to. */
  enter(service: string, flow: AalFlow, rate: number): Unit {
    const start = this.unit(service, flow, [])
    if (!start.failure) this.nodes.add(serviceNode(service))
    const sent = this.messages(start, rate)
    this.add(start, rate, sent)
    for (const [name, perSec] of sent) {
      if (perSec === 0) continue
      const topic = this.topic(name)
      plus(this.topicRates, name, perSec)
      for (const { service: consumer, flow: handler } of topic.consumers) {
        if (this.down.has(consumer)) {
          const key = `${name} ${consumer}`
          this.waiting.set(key, { topic: name, service: consumer, ratePerSec: (this.waiting.get(key)?.ratePerSec ?? 0) + perSec })
          continue
        }
        this.connect(topicNode(name), serviceNode(consumer))
        if (!handler) {
          this.notes.add(`What ${this.name(consumer)} does with ${name} is not known, so its load is not counted.`)
          continue
        }
        const unit = this.unit(consumer, handler, [])
        if (unit.failure) this.notes.add(`${this.name(consumer)} cannot finish handling ${name}: ${unit.failure}`)
        this.add(unit, perSec, sent)
      }
    }
    return start
  }

  /**
   * Messages per second of every topic. Handlers send messages of their own, also in
   * circles, so this repeats until it settles. A request sets off each message once at
   * most: an order that can be cancelled in four places is still only cancelled once.
   */
  private messages(start: Unit, rate: number): Map<string, number> {
    const limit = (name: string): number => rate * Math.max(1, start.sends.get(name)?.times ?? 0)
    let rates = new Map<string, number>()
    for (let round = 0; round < 200; round++) {
      const next = new Map<string, number>()
      for (const [name, { times }] of start.sends) plus(next, name, rate * times)
      for (const [name, perSec] of rates) {
        for (const { service, flow } of this.topic(name).consumers) {
          if (!flow || this.down.has(service)) continue
          for (const [other, { times }] of this.unit(service, flow, []).sends) plus(next, other, perSec * times)
        }
      }
      for (const [name, perSec] of next) next.set(name, Math.min(limit(name), perSec) * (this.shares[name] ?? 1))
      const settled = next.size === rates.size && [...next].every(([name, perSec]) => Math.abs(perSec - (rates.get(name) ?? 0)) < 1e-9)
      rates = next
      if (settled) break
    }
    return rates
  }

  private add(unit: Unit, rate: number, sent: ReadonlyMap<string, number>): void {
    if (rate === 0) return
    for (const [part, times] of unit.loads) plus(this.loads, part, times * rate)
    for (const [from, to] of unit.went) this.connect(from, to)
    for (const [name, { from }] of unit.sends) if (sent.get(name)) for (const sender of from) this.connect(serviceNode(sender), topicNode(name))
  }

  private unit(serviceId: string, flow: AalFlow, above: readonly string[]): Unit {
    const key = `${serviceId} ${flow.id}`
    const known = this.units.get(key)
    if (known) return known
    const unit = this.follow(serviceId, flow, [...above, key])
    this.units.set(key, unit)
    return unit
  }

  private follow(serviceId: string, flow: AalFlow, above: readonly string[]): Unit {
    const service = this.services.get(serviceId)!
    const entry: Visit = { part: '', calls: [] }
    const unit: Unit = { visit: entry, loads: new Map(), sends: new Map(), went: [] }
    if (this.down.has(serviceId)) return { ...unit, failure: `${service.name} is down.` }
    const entryComponent = service.components.get(flow.entry)
    if (!entryComponent) return unit
    entry.part = this.part(service, entryComponent)
    plus(unit.loads, entry.part, 1)

    const inside = new Map([[flow.entry, { visit: entry, times: 1 }]])
    const done = new Set<string>()
    for (const step of flow.steps) {
      const from = inside.get(step.from) ?? { visit: entry, times: 1 }
      const to = service.components.get(step.to)
      if (!to) continue
      const callee = referencedService(this.project, serviceId, step.to)
      const topic = this.project.topics.find((t) => t.name === PUBLISH.exec(step.label)?.[1])
      // Several queries to one database are one call, as in a single design. Different APIs and topics are different calls.
      const key = `${step.from}>${step.to}${callee || topic ? step.label : ''}`
      if (done.has(key)) continue
      done.add(key)
      if (++this.visits > MAX_VISITS) {
        this.notes.add('The paths branch too often to follow all of them, so the load is higher than shown.')
        break
      }
      const edge = service.graph.outgoing.get(step.from)?.find((e) => e.to === step.to)
      const { type, callsPerRequest, optional } = edge ?? PLAIN_EDGE
      const waits = type === 'synchronous' && !step.async
      const times = from.times * callsPerRequest
      const link = (visit: Visit) => void from.visit.calls.push({ to: visit, waits, networkMs: edge?.networkMs ?? 0 })

      if (topic) {
        const broker = this.part(service, to)
        unit.sends.set(topic.name, { times: (unit.sends.get(topic.name)?.times ?? 0) + times, broker, from: [serviceId] })
        continue
      }
      if (callee) {
        const other = this.services.get(callee)!
        const api = findApi(other.flows, step.label)
        const target = api ?? wholeService(other)
        if (above.includes(`${callee} ${target.id}`)) {
          this.notes.add(`${flow.name} of ${service.name} leads back to itself. It is counted once.`)
          continue
        }
        if (!api && other.flows.length > 0) this.notes.add(`${service.name} calls ${step.label} of ${other.name}, but that API was not found there: only the load on ${other.name} itself is counted.`)
        const answer = this.unit(callee, target, above)
        if (answer.failure && !waits) this.notes.add(`A call from ${service.name} is lost: ${answer.failure}`)
        if (answer.failure && waits && !optional) {
          unit.failure = answer.failure
          return unit
        }
        if (answer.failure) continue
        unit.went.push([serviceNode(serviceId), serviceNode(callee)], ...answer.went)
        for (const [part, n] of answer.loads) plus(unit.loads, part, n * times)
        for (const [name, s] of answer.sends) unit.sends.set(name, { times: (unit.sends.get(name)?.times ?? 0) + s.times * times, broker: s.broker, from: [...new Set([...(unit.sends.get(name)?.from ?? []), ...s.from])] })
        link(answer.visit)
        continue
      }
      const seen = inside.get(step.to)
      const visit = seen?.visit ?? { part: '', calls: [] }
      visit.part = this.part(service, to, step.label, unit)
      plus(unit.loads, visit.part, times)
      if (visit !== from.visit) link(visit)
      inside.set(step.to, { visit, times: (seen?.times ?? 0) + times })
    }
    return unit
  }

  private topic(name: string): Topic {
    return this.project.topics.find((t) => t.name === name)!
  }

  private name(service: string): string {
    return this.services.get(service)?.name ?? service
  }

  private connect(from: string, to: string): void {
    this.nodes.add(from).add(to)
    this.edges.add(edgeId(from, to))
  }

  /** Brokers and outside systems are one and the same for all services that use them. */
  private part(service: Service, component: AalComponent, label?: string, unit?: Unit): string {
    const name = plainName(component.name)
    const outside = label !== undefined && this.project.outside.some((o) => o.key === name && o.usedBy.some((u) => u.service === service.id && u.label === label))
    if (outside) unit?.went.push([serviceNode(service.id), outsideNode(name)])
    const broker = /^(event_stream|message_queue)$/.test(component.type) && this.project.topics.some((t) => t.broker !== undefined && plainName(t.broker) === name)
    const key = outside ? outsideNode(name) : broker ? `broker:${name}` : `${service.id} ${component.id}`
    const known = this.components.get(key)
    // Numbers someone entered say more than defaults.
    if (!known || (hasDefaults(known.component) && !hasDefaults(component))) this.components.set(key, { component, service: outside || broker ? null : service.id })
    return key
  }

  results(followed: { entry: TrafficEntry; flow: AalFlow; unit: Unit }[]): ProjectSimulation {
    // A broker takes in every message once.
    const brokers = new Map([...this.units.values()].flatMap((u) => [...u.sends].map(([name, s]) => [name, s.broker] as const)))
    for (const [name, perSec] of this.topicRates) plus(this.loads, brokers.get(name)!, perSec)
    const used = new Map([...this.loads].map(([key, rate]): [string, PartResult & { service: string | null }] => {
      const { component, service } = this.components.get(key)!
      return [key, { key, service, metrics: componentMetrics(component, rate), assumed: hasDefaults(component) }]
    }))
    const response = (part: string): number | null => used.get(part)?.metrics.responseTimeMs ?? (used.has(part) ? null : 0)
    /** The slowest way down, as for a single design. */
    const time = (visit: Visit, all: boolean): number | null => {
      const own = response(visit.part)
      if (own === null) return null
      let slowest = 0
      for (const call of visit.calls) {
        if (!all && !call.waits) continue
        const below = time(call.to, all)
        if (below === null) return null
        slowest = Math.max(slowest, below + call.networkMs)
      }
      return own + slowest
    }
    /** With everything its messages set off; a message that comes round again adds nothing. */
    const finished = (unit: Unit, seen: Map<string, number | null>): number | null => {
      const own = time(unit.visit, true)
      if (own === null) return null
      let after = 0
      for (const [name, { broker }] of unit.sends) {
        if (!this.topicRates.get(name)) continue
        if (!seen.has(name)) {
          seen.set(name, 0)
          let longest: number | null = 0
          for (const { service, flow } of this.topic(name).consumers) {
            if (!flow || this.down.has(service)) continue
            const handled = finished(this.unit(service, flow, []), seen)
            longest = handled === null || longest === null ? null : Math.max(longest, handled)
          }
          const wait = response(broker)
          seen.set(name, longest === null || wait === null ? null : longest + wait)
        }
        const later = seen.get(name)!
        if (later === null) return null
        after = Math.max(after, later)
      }
      return own + after
    }
    const share = (visit: Visit): number => {
      const load = used.get(visit.part)?.metrics.utilization
      return Math.min(1, load ? 1 / load : 1, ...visit.calls.filter((c) => c.waits).map((c) => share(c.to)))
    }
    const services = new Map(this.project.services.map((s): [string, ServiceResult] => {
      const parts = [...used.values()].filter((p) => p.service === s.id)
      const busiest = parts.map((p) => p.metrics).filter((m) => m.utilization !== null).sort((a, b) => b.utilization! - a.utilization!)[0]
      return [s.id, { status: this.down.has(s.id) ? 'down' : parts.length === 0 ? 'idle' : (busiest?.status ?? 'ok'), ...(busiest ? { busiest } : {}), parts }]
    }))
    return {
      entries: followed.map(({ entry, flow, unit }) => ({
        ...entry,
        name: flow.name,
        ...(unit.failure ? { failure: unit.failure, throughputRps: 0, latencyMs: null, doneMs: null } : { throughputRps: entry.ratePerSec * share(unit.visit), latencyMs: time(unit.visit, false), doneMs: finished(unit, new Map()) }),
      })),
      services,
      shared: [...used.values()].filter((p) => p.service === null),
      topics: this.topicRates,
      waiting: [...this.waiting.values()],
      nodes: this.nodes,
      edges: this.edges,
      assumed: [...used.values()].filter((p) => p.assumed).length,
      notes: [...this.notes],
    }
  }
}

/** Everything a request can reach in a design without known paths, each connection once. */
function wholeService(service: Service): AalFlow {
  const main = service.flows.find((f) => f.kind !== 'schedule')?.entry
  const empty = { id: ALL_REQUESTS, kind: 'http' as const, name: 'All requests', steps: [], gaps: [] }
  // Its paths are known, just not this one.
  if (main) return { ...empty, entry: main }
  const entry = pickDefaultEntry(service.aal) ?? ''
  const { order, backEdges } = topologicalOrder(service.graph, entry)
  return { ...empty, entry, steps: order.flatMap((id) => (service.graph.outgoing.get(id) ?? []).filter((e) => !backEdges.has(e.id)).map((e) => ({ from: e.from, to: e.to, label: 'calls', ...(e.type === 'synchronous' ? {} : { async: true }) }))) }
}
