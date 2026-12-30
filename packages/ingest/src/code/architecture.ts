/**
 * From code facts to architecture: which services exist, what they use, who calls
 * whom, and the path of every API. Manifest detections are the starting point
 * when there are any; code fills in what they cannot show. Everything carries the
 * file and line it came from, and whatever could not be followed is said so.
 */
import { getComponentTypeDef } from '@artimus/aal-spec'
import type { CodeEvidence, DetectedComponent, DetectedConnection, DetectedFlow, FlowStep, Detections, Provenance } from '../types'
import type { CallFact, FileFacts, UrlFact } from './facts'
import { findEndpoints, joinPath, type Endpoint } from './endpoints'
import { EffectReader, type Destination, type Effect } from './effects'
import { LIBRARIES, libraryById, libraryOfArtifact, libraryOfModule, libraryOfScheme, sameKindOfStore, type Library } from './libraries'
import { buildCodeMap, CodeNames, type Reached } from './code-map'
import { normalizeName, type Project } from './projects'
import { refKey, Resolver, type Ref } from './resolver'

const MAX_FLOWS = 500
const MAX_CALL_DEPTH = 25
const MAX_CALLS_PER_CONNECTION = 12
const LOCAL = /^(localhost|127\.0\.0\.1|0\.0\.0\.0|host\.docker\.internal|\[?::1\]?)$/
const PUBLIC_HOST = /^(?!.*\.(local|internal|svc|lan|test|example)$)(?!(www\.)?example\.(com|org|net)$)[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/

interface Service {
  project: Project
  key: string
  component: DetectedComponent
  /** Key of the process that runs queued tasks (Celery); the service itself when there is none. */
  workerKey: string
  /** Starts the scheduled jobs; the service itself when it is only a scheduler. */
  timersKey: string
  resolver: Resolver
  effects: EffectReader
  endpoints: Endpoint[]
  libraries: Map<Library, { evidence: string; file: string; line: number; confidence: number }>
  /** Ids of its classes and methods. */
  names: CodeNames
}

/** The queued task a scheduled job starts, when it runs in a worker process. */
const taskOf = (service: Service, job: Endpoint): Endpoint | undefined => (job.handler ? service.endpoints.find((e) => e.task && e.handler && refKey(e.handler) === refKey(job.handler!)) : undefined)

const asyncType = (type: string): boolean => type === 'message_queue' || type === 'event_stream'
const labelOf = (c: DetectedComponent): string => `${c.name} ${c.provider ?? ''}`

/**
 * The same system is often described twice (compose for development, Kubernetes
 * for production). Keep the fullest description and fold the others into it.
 */
export function mergeManifests(detections: Detections): Detections {
  const setOf = ({ source }: DetectedComponent): string => (source.detector === 'compose' ? `compose:${source.file}` : source.detector === 'kubernetes' ? `kubernetes:${source.file.split('/').slice(0, -1).join('/')}` : source.detector)
  const sets = new Map<string, DetectedComponent[]>()
  for (const c of detections.components) sets.set(setOf(c), [...(sets.get(setOf(c)) ?? []), c])
  if (sets.size < 2) return detections
  const ordered = [...sets].sort(([a, x], [b, y]) => y.length - x.length || a.length - b.length || a.localeCompare(b))
  const kept: DetectedComponent[] = []
  const alias = new Map<string, string>()
  const byName = new Map<string, DetectedComponent>()
  for (const [, components] of ordered) {
    const fresh: DetectedComponent[] = []
    // Two services may each bring a database called "db"; only a set that mostly repeats another describes the same system.
    const repeated = components.filter((c) => byName.has(normalizeName(c.name))).length
    const sameSystem = repeated * 2 > components.length && (components.length > 1 || !/^(data|messaging)$/.test(getComponentTypeDef(components[0]!.type)?.category ?? ''))
    for (const c of components) {
      const same = sameSystem ? byName.get(normalizeName(c.name)) : undefined
      if (same) {
        alias.set(c.key, same.key)
        if (c.public) same.public = true
        same.build ??= c.build
        same.replicas ??= c.replicas
        same.hosts = [...new Set([...(same.hosts ?? []), ...(c.hosts ?? [])])]
      } else fresh.push(c)
    }
    for (const c of fresh) {
      const copy = { ...c }
      kept.push(copy)
      if (!byName.has(normalizeName(c.name))) byName.set(normalizeName(c.name), copy)
    }
  }
  const seen = new Set<string>()
  const connections = detections.connections.map((k) => ({ ...k, fromKey: alias.get(k.fromKey) ?? k.fromKey, toKey: alias.get(k.toKey) ?? k.toKey }))
    .filter((k) => k.fromKey !== k.toKey && !seen.has(`${k.fromKey}>${k.toKey}`) && seen.add(`${k.fromKey}>${k.toKey}`))
  const folded = alias.size > 0 ? [`${alias.size} component(s) described in several manifests were combined`] : []
  return { ...detections, components: kept, connections, notes: [...detections.notes, ...folded] }
}

/** Compare a called path with a declared one: 0 = no match, higher = closer. */
export function matchPath(called: string, declared: string): number {
  const split = (p: string) => p.split('/').filter(Boolean).map((s) => (/[{<:*]/.test(s) || s === '%s' ? '*' : s.toLowerCase()))
  const a = split(called)
  const b = split(declared)
  const fits = (x: string[], y: string[]) => x.every((s, i) => s === y[i] || s === '*' || y[i] === '*')
  if (a.length === b.length && fits(a, b)) return 100 + a.filter((s, i) => s === b[i] && s !== '*').length
  // A gateway or mount point may add or drop leading segments; require a real word in common.
  const [long, short] = a.length > b.length ? [a, b] : [b, a]
  const tail = long.slice(long.length - short.length)
  return short.length > 0 && fits(short, tail) && short.some((s, i) => s !== '*' && s === tail[i]) ? 10 + short.length : 0
}

export function buildArchitecture(projects: readonly Project[], manifests: Detections): Detections {
  const components = new Map(manifests.components.map((c) => [c.key, { ...c }]))
  const connections = new Map<string, DetectedConnection>()
  for (const k of manifests.connections) connections.set(`${k.fromKey}>${k.toKey}`, { ...k })
  const notes = [...manifests.notes]

  const services = findServices(projects, components, notes)
  if (services.length === 0) return manifests
  const single = services.length === 1

  // ---- Naming what a call reaches ----------------------------------------

  const manifestLinks = (key: string) => manifests.connections.filter((k) => k.fromKey === key).map((k) => components.get(k.toKey)!).filter(Boolean)

  const byHost = (host: string): DetectedComponent | undefined => {
    const label = host.split('.')[0]!
    const all = [...components.values()]
    return all.find((c) => c.name.toLowerCase() === label || c.hosts?.includes(label) || c.hosts?.includes(host))
      ?? services.find((s) => s.project.aliases.has(normalizeName(label)))?.component
      ?? (label.length > 2 ? all.find((c) => normalizeName(c.name) === normalizeName(label)) : undefined)
  }

  const add = (c: DetectedComponent): DetectedComponent => {
    const existing = components.get(c.key)
    if (existing) return existing
    components.set(c.key, c)
    return c
  }

  const outside = (key: string, name: string, at: { file: string; line: number }, evidence: string, confidence: number): DetectedComponent =>
    add({ key, name, type: 'service', outside: true, source: { file: at.file, line: at.line, detector: 'source', confidence, evidence } })

  const destination = (service: Service, to: Destination, at: { file: string; line: number }): DetectedComponent | undefined => {
    if (to.kind === 'name') {
      const found = services.find((s) => s !== service && s.project.aliases.has(normalizeName(to.name)))?.component ?? [...components.values()].find((c) => c.key !== service.key && normalizeName(c.name) === normalizeName(to.name))
      // The manifest may give its full name: `ORDER_SERVICE_URL: http://order-service:8080`.
      const written = service.component.peers?.find((host) => host !== to.name && host.startsWith(`${to.name}-`) && normalizeName(host) === normalizeName(to.name))
      return found ?? outside(`code:#service:${normalizeName(to.name)}`, written ?? to.name, at, `called through ${to.from}; not found in this repository`, 0.5)
    }
    if (LOCAL.test(to.host)) {
      const local = to.port ? services.find((s) => s !== service && s.project.ports.includes(to.port!)) : undefined
      return local?.component
    }
    const found = byHost(to.host)
    if (found) return found.key === service.key ? undefined : found
    if (PUBLIC_HOST.test(to.host)) return outside(`code:#host:${to.host}`, to.host, at, `the code calls https://${to.host}`, 0.8)
    return outside(`code:#service:${normalizeName(to.host)}`, to.host, at, `the code calls host "${to.host}"; not found in this repository`, 0.6)
  }

  /** Which database an object mapper talks to: configuration first, then the installed driver. */
  const product = (service: Service, library: Library): Library => {
    if (!library.anyDatabase) return library
    const fits = (l: Library | undefined): l is Library => l !== undefined && l.kind === 'store' && !l.anyDatabase && (l.type === 'relational_database' || (library.anyDatabase === 'any' && l.type === 'nosql_database'))
    const configured = [...configuredStores(service)].map((s) => s.library).filter(fits)
    const drivers = [...[...service.libraries.keys()], ...[...service.project.dependencies].map(libraryOfArtifact)].filter(fits)
    const linked = LIBRARIES.filter(fits).filter((l) => manifestLinks(service.key).some((c) => c.type === l.type && labelOf(c).toLowerCase().includes(l.id.replace('postgresql', 'postgres'))))
    return configured.find((l) => !l.embedded) ?? linked[0] ?? drivers.find((l) => !l.embedded) ?? configured[0] ?? drivers[0] ?? library
  }

  function configuredStores(service: Service): { library: Library; host: string; file: string; line: number }[] {
    return [
      ...service.project.config.flatMap((c) => urls(c.value).map((u) => ({ library: libraryOfScheme(u.scheme), host: u.host, file: c.file, line: c.line }))),
      ...service.project.config.filter((c) => /\.(mongodb|redis|rabbitmq)\.host$/.test(c.key)).map((c) => ({ library: libraryById(/\.(mongodb|redis|rabbitmq)\.host$/.exec(c.key)![1]!), host: c.value, file: c.file, line: c.line })),
      ...service.project.files.flatMap((f) => f.urls.map((u) => ({ library: libraryOfScheme(u.scheme), host: u.host, file: f.path, line: u.line }))),
    ].filter((s): s is { library: Library; host: string; file: string; line: number } => s.library !== undefined)
  }

  const storeCache = new Map<string, DetectedComponent>()
  const storeOf = (service: Service, raw: Library, at: { file: string; line: number }): DetectedComponent => {
    const library = product(service, raw)
    const cacheKey = `${service.key} ${library.id}`
    const cached = storeCache.get(cacheKey)
    if (cached) return cached
    const candidates = [...components.values()].filter((c) => c.source.detector !== 'source' && sameKindOfStore(library, c.type, labelOf(c)))
    const configured = configuredStores(service).filter((s) => s.library === library).map((s) => candidates.find((c) => c.name.toLowerCase() === s.host || c.hosts?.includes(s.host)))[0]
    const own = [...service.project.aliases]
    const linked = manifestLinks(service.key).find((c) => candidates.includes(c))
      // Celery and similar run on whichever queue or cache is deployed.
      ?? (library.id === 'celery' || library.id === 'task-queue' ? manifestLinks(service.key).find((c) => c.type === 'message_queue') : undefined)
    const found = configured ?? linked ?? candidates.find((c) => own.some((a) => a.length > 2 && normalizeName(c.name).startsWith(a))) ?? (candidates.length === 1 ? candidates[0] : undefined)
    const shared = library.kind === 'broker'
    const component = found ?? add({
      key: shared ? `code:#${library.id}` : `code:${service.project.id}#${library.id}`,
      name: shared || single ? library.name : `${service.component.name} ${library.name}`,
      type: library.type!,
      source: { file: at.file, line: at.line, detector: 'source', confidence: library.anyDatabase || library.embedded ? 0.6 : 0.8, evidence: shared ? `${service.component.name} uses ${library.name}` : `${service.component.name} uses ${library.name}${single ? '' : '; assumed to be its own'}` },
    })
    storeCache.set(cacheKey, component)
    return component
  }

  const connect = (from: string, to: string, type: DetectedConnection['type'], protocol: string | undefined, evidence: CodeEvidence, source: Provenance): void => {
    if (from === to) return
    const id = `${from}>${to}`
    const existing = connections.get(id)
    if (!existing) {
      connections.set(id, { fromKey: from, toKey: to, type, ...(protocol ? { protocol } : {}), source, calls: [evidence] })
      return
    }
    // The code is better evidence than a manifest: it shows the call itself.
    if (!existing.calls) connections.set(id, { ...existing, type, ...(protocol ? { protocol } : {}), source: source.confidence >= existing.source.confidence ? source : existing.source, calls: [evidence] })
    else if (existing.calls.length < MAX_CALLS_PER_CONNECTION && !existing.calls.some((c) => c.label === evidence.label && c.file === evidence.file)) existing.calls.push(evidence)
  }

  interface Reach {
    component?: DetectedComponent
    async?: boolean
    protocol?: string
    /** Where the call continues inside another service. */
    next?: { service: Service; endpoint: Endpoint }[]
    gap?: string
  }

  const reach = (service: Service, effect: Effect): Reach => {
    switch (effect.kind) {
      case 'store':
        return { component: storeOf(service, effect.library, effect), protocol: product(service, effect.library).protocol }
      case 'external':
      {
        const library = modelVendor(service, effect.library)
        return { component: outside(`code:#${library.id}`, library.name, effect, `the code uses the ${library.name} client`, 0.8), protocol: library.protocol }
      }
      case 'publish': {
        const component = storeOf(service, effect.library, effect)
        const next = effect.task
          ? service.endpoints.filter((e) => e.task && e.handler && refKey(e.handler) === refKey(effect.task!)).map((endpoint) => ({ service, endpoint }))
          : services.flatMap((s) => s.endpoints.filter((e) => e.kind === 'message' && !e.task && effect.topic !== undefined && e.subject === effect.topic).map((endpoint) => ({ service: s, endpoint })))
        return { component, async: true, protocol: effect.library.protocol, next }
      }
      case 'grpc': {
        const owner = services.find((s) => s.endpoints.some((e) => e.kind === 'grpc' && e.subject === effect.service))
        const component = owner?.component ?? byHost(effect.service.toLowerCase()) ?? outside(`code:#service:${normalizeName(effect.service)}`, effect.service, effect, `the code calls gRPC service ${effect.service}; not found in this repository`, 0.6)
        const endpoint = owner?.endpoints.find((e) => e.kind === 'grpc' && e.subject === effect.service && e.method?.toLowerCase() === effect.method.toLowerCase())
        return { component, protocol: 'gRPC', ...(endpoint ? { next: [{ service: owner!, endpoint }] } : {}) }
      }
      case 'http': {
        const component = effect.destination ? destination(service, effect.destination, effect) : undefined
        if (!component) return { gap: `${effect.label} at ${effect.file}:${effect.line}: the address is decided at run time` }
        const target = services.find((s) => s.key === component.key)
        const endpoint = target && effect.path ? bestEndpoint(target, effect.method, effect.path) : undefined
        return { component, protocol: component.outside && component.key.startsWith('code:#host:') ? 'HTTPS' : 'HTTP', ...(endpoint ? { next: [{ service: target!, endpoint }] } : {}) }
      }
    }
  }

  const describe = (component: DetectedComponent, effect: Effect): Provenance => ({
    file: effect.file, line: effect.line, detector: 'source',
    confidence: effect.kind === 'http' && effect.destination?.kind === 'name' ? 0.7 : 0.9,
    evidence: effect.kind === 'store' || effect.kind === 'external' ? `the code calls ${component.name} (${effect.label})` : `the code calls ${effect.label}`,
  })

  // ---- Walking the code ----------------------------------------------------

  const callsIn = new Map<FileFacts, Map<string, CallFact[]>>()
  /** Calls written in a function, including its inline functions, in source order. */
  const bodyOf = (ref: Ref): CallFact[] => {
    let index = callsIn.get(ref.file)
    if (!index) {
      callsIn.set(ref.file, (index = new Map()))
      const parents = new Map(ref.file.symbols.map((s) => [s.id, s]))
      for (const call of ref.file.calls) {
        for (let id = call.in; id !== undefined; id = parents.get(id)?.parent) {
          index.set(id, [...(index.get(id) ?? []), call])
          if (parents.get(id)?.kind !== 'closure') break
        }
      }
    }
    return index.get(ref.symbol.id) ?? []
  }

  /** Dependencies FastAPI runs before the handler. */
  const injected = (service: Service, ref: Ref): Ref[] => {
    if (ref.file.language !== 'python') return []
    const direct = bodyOf(ref).filter((c) => /(^|\.)(Depends|Security)$/.test(c.callee)).flatMap((c) => c.references)
      .map((r) => service.resolver.resolvePath(ref.file, undefined, r)).flatMap((o) => (o?.kind === 'function' ? [o.ref] : []))
    const typed = ref.file.bindings.filter((b) => b.in === ref.symbol.id && b.type).map((b) => service.resolver.dependencyOfType(ref.file, b.type!)).filter((r): r is Ref => r !== undefined)
    return [...direct, ...typed]
  }

  type Item = { effect: Effect } | { target: Ref }
  const itemCache = new Map<string, Item[]>()
  /** Effects and calls of one function, in the order they are written. */
  const itemsOf = (service: Service, ref: Ref): Item[] => {
    const key = `${service.key} ${refKey(ref)}`
    let items = itemCache.get(key)
    if (!items) {
      const calls = bodyOf(ref)
      const { effects, targets } = service.effects.read(ref.file, calls)
      const ordered = [...effects.map((effect) => ({ line: effect.line, item: { effect } as Item })), ...calls.flatMap((c) => (targets.get(c) ?? []).map((target) => ({ line: c.line, item: { target } as Item })))]
      items = [...injected(service, ref).map((target) => ({ target })), ...ordered.sort((a, b) => a.line - b.line).map((o) => o.item)]
      itemCache.set(key, items)
    }
    return items
  }

  const visitAll = (service: Service, starts: readonly Ref[], from: string): void => {
    const seen = new Set<string>()
    const queue = [...starts]
    while (queue.length > 0) {
      const ref = queue.pop()!
      if (seen.has(refKey(ref))) continue
      seen.add(refKey(ref))
      for (const item of itemsOf(service, ref)) {
        if ('target' in item) queue.push(item.target)
        else record(service, item.effect, from)
      }
    }
  }
  /** Service > component pairs seen as a call in the code, to tell used from unused ones below. */
  const recorded = new Map<string, Service>()
  const record = (service: Service, effect: Effect, from: string): void => {
    const { component, async, protocol } = reach(service, effect)
    if (component) recorded.set(`${from}>${component.key}`, service)
    if (component) connect(from, component.key, async ? 'asynchronous' : 'synchronous', protocol, { label: effect.label, file: effect.file, line: effect.line }, describe(component, effect))
  }

  for (const service of services) {
    const tasks = new Set(service.endpoints.filter((e) => e.task && e.handler).map((e) => refKey(e.handler!)))
    if (tasks.size > 0) {
      const worker = [...components.values()].find((c) => c.key !== service.key && c.source.detector !== 'source' && (/(worker|celery)/i.test(c.name)) && (!c.build || c.build === service.component.build))
      const first = service.endpoints.find((e) => e.task)!
      service.workerKey = (worker ?? add({
        key: `code:${service.project.id}#worker`, name: `${service.component.name} worker`, type: 'worker',
        source: { file: first.file, line: first.line, detector: 'source', confidence: 0.8, evidence: `runs ${tasks.size} queued task(s)` },
      })).key
    }
    const functions = service.project.files.flatMap((file) => file.symbols.filter((s) => s.kind !== 'closure').map((symbol) => ({ file, symbol })))
    visitAll(service, functions.filter((f) => !tasks.has(refKey(f))), service.key)
    visitAll(service, functions.filter((f) => tasks.has(refKey(f))), service.workerKey)
    // Calls at file level run on import.
    for (const file of service.project.files) for (const effect of service.effects.read(file, file.calls.filter((c) => !c.in)).effects) record(service, effect, service.key)

    // Libraries used without a call that could be pinned down, e.g. annotations only.
    for (const [imported, at] of service.libraries) {
      const library = modelVendor(service, imported)
      if (library.kind !== 'store' && library.kind !== 'broker' && library.kind !== 'external') continue
      const target = library.kind === 'external' ? outside(`code:#${library.id}`, library.name, at, at.evidence, at.confidence) : storeOf(service, library, at)
      const linked = [...connections.values()].some((k) => (k.fromKey === service.key || k.fromKey === service.workerKey) && k.toKey === target.key && k.calls)
      const consumes = library.kind === 'broker' && service.endpoints.some((e) => e.kind === 'message')
      if (!linked && !consumes) connect(service.key, target.key, library.kind === 'broker' ? 'asynchronous' : 'synchronous', library.kind === 'broker' ? library.protocol : product(service, library).protocol, { label: at.evidence, file: at.file, line: at.line }, { file: at.file, line: at.line, detector: 'source', confidence: at.confidence, evidence: at.evidence })
    }

    for (const e of service.endpoints.filter((x) => x.kind === 'message')) {
      const library = e.task ? libraryById('celery') : [...service.libraries.keys()].find((l) => l.kind === 'broker')
      if (!library) continue
      const queue = storeOf(service, library, e)
      const consumer = e.task ? service.workerKey : service.key
      connect(queue.key, consumer, 'asynchronous', library.protocol, { label: e.name, file: e.file, line: e.line }, { file: e.file, line: e.line, detector: 'source', confidence: 0.9, evidence: e.name })
      // A manifest can only say "depends on the broker"; the code shows this side only reads.
      const reverse = connections.get(`${consumer}>${queue.key}`)
      if (reverse && !reverse.calls) connections.delete(`${consumer}>${queue.key}`)
    }

    // Jobs that start on a clock.
    const jobs = service.endpoints.filter((e) => e.kind === 'schedule')
    if (jobs.length > 0) {
      const first = jobs[0]!
      const beat = [...components.values()].find((c) => c.key !== service.key && c.type === 'scheduler' && c.source.detector !== 'source' && !c.schedules && (c.build !== undefined ? c.build === service.component.build : jobs.some((j) => taskOf(service, j)) && /beat|schedul|cron/i.test(c.name)))
      const timers = service.component.type === 'scheduler' ? service.component : (beat ?? add({
        key: `code:${service.project.id}#timers`, name: `${service.component.name} timers`, type: 'scheduler',
        source: { file: first.file, line: first.line, detector: 'source', confidence: 0.9, evidence: `starts ${jobs.length} job(s) on a schedule` },
      }))
      timers.schedules = [...(timers.schedules ?? []), ...jobs.map((j) => ({ name: j.name, timing: j.timing! }))]
      service.timersKey = timers.key
      for (const j of jobs) {
        const label = { label: `${j.name}: ${j.timing}`, file: j.file, line: j.line }
        const evidence: Provenance = { file: j.file, line: j.line, detector: 'source', confidence: 0.9, evidence: `runs ${j.name} ${j.timing}` }
        const to = taskOf(service, j) ? storeOf(service, libraryById('celery'), j).key : service.key
        if (to !== timers.key) connect(timers.key, to, 'asynchronous', undefined, label, evidence)
      }
    }

    for (const route of service.project.gateway) {
      const target = byHost(route.target.host)
      if (target && target.key !== service.key) connect(service.key, target.key, 'synchronous', 'HTTP', { label: `route ${route.path}`, file: route.file, line: route.line }, { file: route.file, line: route.line, detector: 'source', confidence: 0.9, evidence: `gateway route ${route.path}` })
    }
    // Other services named in configuration (configuration server, registry, …).
    for (const c of service.project.config) {
      if (/\broutes\b/.test(c.key)) continue
      for (const u of urls(c.value)) {
        if (!/^https?$/.test(u.scheme) || LOCAL.test(u.host)) continue
        const target = byHost(u.host)
        if (target && target.key !== service.key && !connections.has(`${service.key}>${target.key}`)) connect(service.key, target.key, 'synchronous', 'HTTP', { label: `setting ${c.key}`, file: c.file, line: c.line }, { file: c.file, line: c.line, detector: 'source', confidence: 0.7, evidence: `setting ${c.key} points at ${u.host}` })
      }
    }
  }

  // ---- The path of every API -------------------------------------------------

  /** `ReportService.cleanup`; inline functions count as the function around them. */
  const functionName = (ref: Ref): string | undefined => {
    let symbol: Ref['symbol'] | undefined = ref.symbol
    while (symbol?.kind === 'closure') {
      const { parent }: Ref['symbol'] = symbol
      symbol = ref.file.symbols.find((s) => s.id === parent)
    }
    return symbol?.kind === 'function' ? symbol.id.split('@')[0] : undefined
  }

  const flows: DetectedFlow[] = []
  const trace = (flow: DetectedFlow, service: Service, endpoint: Endpoint): void => {
    const stepId = (fromKey: string, toKey: string, e: CodeEvidence & Pick<FlowStep, 'query'>) => `${fromKey}>${toKey}>${e.label}>${e.query?.text ?? ''}`
    const steps = new Set(flow.steps.map((s) => stepId(s.fromKey, s.toKey, s)))
    const entered = new Set<string>()
    const enter = (at: Service, e: Endpoint): void => {
      const id = `${at.key} ${e.kind} ${e.name}`
      if (entered.has(id) || !e.handler) return
      entered.add(id)
      const seen = new Set<string>()
      const from = e.task ? at.workerKey : at.key
      const walk = (ref: Ref, depth: number): void => {
        if (seen.has(refKey(ref)) || depth > MAX_CALL_DEPTH) return
        seen.add(refKey(ref))
        for (const item of itemsOf(at, ref)) {
          if ('target' in item) {
            walk(item.target, depth + 1)
            continue
          }
          const { component, async, next, gap } = reach(at, item.effect)
          if (gap && !flow.gaps.includes(gap)) flow.gaps.push(gap)
          if (!component || component.key === from) continue
          step(from, component.key, item.effect, async, functionName(ref))
          for (const n of next ?? []) {
            const consumer = n.endpoint.task ? n.service.workerKey : n.service.key
            if (async) step(component.key, consumer, { label: n.endpoint.name, file: n.endpoint.file, line: n.endpoint.line }, true)
            enter(n.service, n.endpoint)
          }
          if (item.effect.kind === 'http' && !component.outside && !next?.length) {
            const readable = services.some((s) => s.key === component.key)
            const text = readable ? `${component.name} has no API matching ${item.effect.label}` : `${component.name} is not written in Python or Java, so its own calls are not shown`
            if (!flow.gaps.includes(text)) flow.gaps.push(text)
          }
        }
      }
      for (const ref of [e.handler, ...(e.also ?? [])]) walk(ref, 0)
    }
    const step = (fromKey: string, toKey: string, e: CodeEvidence & Pick<FlowStep, 'query'>, async?: boolean, within?: string): void => {
      const id = stepId(fromKey, toKey, e)
      if (fromKey === toKey || steps.has(id)) return
      steps.add(id)
      flow.steps.push({ fromKey, toKey, label: e.label, file: e.file, line: e.line, ...(async ? { async } : {}), ...(within ? { in: within } : {}), ...(e.query ? { query: { kind: e.query.kind, text: e.query.text } } : {}) })
    }
    enter(service, endpoint)
  }

  let dropped = 0
  const start = (service: Service, endpoint: Endpoint, entry?: { service: Service; path: string; file: string; line: number }): void => {
    if (flows.length >= MAX_FLOWS) return void dropped++
    const entryKey = entry?.service.key ?? (endpoint.kind === 'schedule' ? service.timersKey : endpoint.task ? service.workerKey : service.key)
    const path = entry?.path ?? endpoint.path
    const name = endpoint.kind === 'http' ? `${endpoint.method} ${path}` : endpoint.name
    const flow: DetectedFlow = {
      id: `${entryKey} ${name}`, kind: endpoint.kind, name, ...(endpoint.kind === 'http' ? { method: endpoint.method!, path: path! } : {}), ...(endpoint.timing ? { timing: endpoint.timing } : {}),
      entryKey, file: endpoint.file, line: endpoint.line, steps: [], gaps: [],
    }
    if (entry) flow.steps.push({ fromKey: entryKey, toKey: service.key, label: `${endpoint.method} ${endpoint.path}`, file: entry.file, line: entry.line })
    const task = endpoint.kind === 'schedule' ? taskOf(service, endpoint) : undefined
    if (endpoint.kind === 'schedule') {
      const at = { file: endpoint.file, line: endpoint.line, async: true }
      const to = task ? storeOf(service, libraryById('celery'), endpoint).key : service.key
      if (to !== entryKey) flow.steps.push({ fromKey: entryKey, toKey: to, label: endpoint.timing!, ...at })
      if (task) flow.steps.push({ fromKey: to, toKey: service.workerKey, label: task.name, file: task.file, line: task.line, async: true })
      if (!endpoint.handler) flow.gaps.push(`${endpoint.name}: the function it runs was not found in this repository`)
    }
    if (endpoint.shared) flow.gaps.push(`One function handles ${endpoint.shared.join(', ')}: the steps of all of them are listed`)
    const purpose = (task ?? endpoint).handler?.symbol.purpose
    if (purpose) flow.description = purpose
    const handler = (task ?? endpoint).handler
    const method = handler && service.names.methodOf(handler)
    if (method) flow.handler = { key: service.key, method }
    trace(flow, service, task ?? endpoint)
    flows.push(flow)
  }
  for (const service of services) {
    for (const endpoint of service.endpoints) {
      const exposed = endpoint.kind === 'http' ? services.flatMap((g) => g.project.gateway.flatMap((r) => {
        const path = byHost(r.target.host)?.key === service.key ? publicPath(r.path, r.strip, endpoint.path!) : undefined
        return path ? [{ service: g, path, file: r.file, line: r.line }] : []
      })) : []
      if (exposed.length > 0) start(service, endpoint, exposed[0])
      else start(service, endpoint)
    }
  }
  if (dropped > 0) notes.push(`${dropped} API path(s) left out: only the first ${MAX_FLOWS} are kept`)

  // ---- Calls nothing leads to ------------------------------------------------

  const used = new Set(flows.flatMap((f) => f.steps.map((s) => `${s.fromKey}>${s.toKey}`)))
  for (const service of services) {
    // Code that runs without a request: file level, `main`, and hooks a framework calls.
    const seen = new Set<string>()
    const queue: Ref[] = []
    const use = (effect: Effect): void => {
      const { component } = reach(service, effect)
      if (component) for (const from of [service.key, service.workerKey]) used.add(`${from}>${component.key}`)
    }
    for (const file of service.resolver.files) {
      const { effects, targets } = service.effects.read(file, file.calls.filter((c) => !c.in))
      effects.forEach(use)
      queue.push(...[...targets.values()].flat())
      for (const symbol of file.symbols) {
        const hooked = file.annotations.some((a) => a.on === symbol.id && !PLAIN_ANNOTATION.test(a.name))
        if (symbol.kind === 'function' && (symbol.name === 'main' || hooked)) queue.push({ file, symbol })
      }
    }
    while (queue.length > 0) {
      const ref = queue.pop()!
      if (seen.has(refKey(ref))) continue
      seen.add(refKey(ref))
      for (const item of itemsOf(service, ref)) {
        if ('target' in item) queue.push(item.target)
        else use(item.effect)
      }
    }
  }
  // Without entry points, or with paths left out, "nothing uses it" would be a guess.
  if (dropped === 0) for (const [pair, service] of recorded) {
    const connection = connections.get(pair)
    if (connection && service.endpoints.length > 0 && !used.has(pair)) connection.unreached = true
  }

  // Users enter where APIs are offered that no other service calls.
  const called = new Set([...connections.values()].filter((k) => !asyncType(components.get(k.fromKey)?.type ?? '') && !/^(client|scheduler)$/.test(components.get(k.fromKey)?.type ?? '')).map((k) => k.toKey))
  const offers = new Set(flows.filter((f) => f.kind === 'http').map((f) => f.entryKey))
  if (offers.size > 0) {
    const free = [...offers].filter((k) => !called.has(k))
    const entries = new Set(free.length > 0 ? free : offers)
    for (const c of components.values()) {
      const frontend = c.public && !services.some((s) => s.key === c.key) && !called.has(c.key) && (/front|web|ui|client|spa/i.test(c.name) || [...connections.values()].some((k) => k.fromKey === c.key && offers.has(k.toKey)))
      c.public = entries.has(c.key) || Boolean(frontend)
    }
  }

  // ---- Inside each service ---------------------------------------------------

  const drawn = new Set(components.keys())
  const code = services.map((service) => buildCodeMap({
    components: [...new Set([service.key, service.workerKey, service.timersKey])],
    language: service.project.language,
    resolver: service.resolver,
    endpoints: service.endpoints,
    names: service.names,
    read: (file, calls) => service.effects.read(file, calls),
    bodyOf,
    injected: (ref) => injected(service, ref),
    reach: (effect): Reached => {
      const { component, async, next, gap } = reach(service, effect)
      if (component && !drawn.has(component.key)) {
        // Only shared code that nothing here runs gets there: it is not on the diagram.
        components.delete(component.key)
        return {}
      }
      return {
        ...(component ? { component: component.key } : {}), ...(async ? { async } : {}), ...(gap ? { gap: true } : {}),
        next: (next ?? []).flatMap((n) => {
          const method = n.endpoint.handler && n.service.names.methodOf(n.endpoint.handler)
          return method ? [{ component: n.service.key, method }] : []
        }),
      }
    },
  }))
  return { components: [...components.values()], connections: [...connections.values()], notes, flows, code }
}

/** Says something about a function without making a framework call it. */
const PLAIN_ANNOTATION = /(^|\.)(Override|Deprecated|SuppressWarnings|SafeVarargs|Nullable|NonNull|Transactional|Query|Modifying|Async|Cacheable|CacheEvict|CachePut|Retryable|Valid|JsonIgnore|JsonProperty|staticmethod|classmethod|abstractmethod|property|cached_property|override|overload|wraps|cache|lru_cache|retry|setter|getter|contextmanager|asynccontextmanager|validator|field_validator|model_validator)$/

const urls = (text: string): Pick<UrlFact, 'scheme' | 'host' | 'port' | 'path'>[] => {
  const found = [...text.matchAll(/([a-z][a-z0-9+.-]*):\/\/(?:[^@/\s]*@)?([a-z0-9_][a-z0-9_.-]*)(?::(\d+))?/gi)]
  return found.map((m) => ({ scheme: m[1]!.toLowerCase(), host: m[2]!.toLowerCase(), ...(m[3] ? { port: Number(m[3]) } : {}), path: '' }))
}

/** Public path of an endpoint behind a gateway route, or undefined when the route does not cover it. */
export function publicPath(pattern: string, strip: number, path: string): string | undefined {
  const prefix = pattern.replace(/\/?\*+$/, '')
  if (strip > 0) return joinPath(prefix.split('/').filter(Boolean).slice(0, strip).join('/'), path)
  if (path === prefix || path.startsWith(`${prefix}/`) || prefix === '') return path
  return matchPath(prefix, path) >= 100 ? path : undefined
}

function bestEndpoint(service: Service, method: string, path: string): Endpoint | undefined {
  let best: { endpoint: Endpoint; score: number } | undefined
  for (const endpoint of service.endpoints) {
    if (endpoint.kind !== 'http' || (method !== 'ANY' && endpoint.method !== 'ANY' && endpoint.method !== method)) continue
    const score = matchPath(path, endpoint.path!)
    if (score > (best?.score ?? 0)) best = { endpoint, score }
  }
  return best?.endpoint
}

/** Runnable projects, each tied to the manifest component that deploys it when there is one. */
function findServices(projects: readonly Project[], components: Map<string, DetectedComponent>, notes: string[]): Service[] {
  const isLibraryOf = (user: Project, other: Project) => other !== user && [...other.aliases].some((a) => [...user.dependencies].some((d) => normalizeName(d) === a))
  // Best pairs first, so a repository-wide build file cannot take a service from its own folder.
  const assigned = new Map<Project, DetectedComponent>()
  const claimed = new Set<string>()
  const pairs = projects.flatMap((project) => [...components.values()].filter((c) => matches(project, c)).map((c) => ({ project, c, rank: rank(project, c) })))
  for (const { project, c } of pairs.sort((a, b) => b.rank - a.rank)) {
    if (assigned.has(project) || claimed.has(c.key)) continue
    assigned.set(project, c)
    claimed.add(c.key)
  }
  const services: Service[] = []
  const skipped: string[] = []
  const drafts = projects.map((project) => {
    const libraries = projects.filter((p) => isLibraryOf(project, p) && !p.entry)
    const resolver = new Resolver([...project.files, ...libraries.flatMap((l) => l.files)])
    const endpoints = findEndpoints(project, resolver)
    return { project, resolver, endpoints, manifest: assigned.get(project) }
  })
  for (const { project, resolver, endpoints, manifest } of drafts) {
    const loadTest = project.files.flatMap((f) => f.imports.filter((i) => libraryOfModule(i.module)?.kind === 'load-test').map((i) => ({ file: f.path, line: i.line })))[0]
    // A loop in a shared library does not make it a program of its own.
    const runnable = endpoints.some((e) => !e.loop) || project.gateway.length > 0 || Boolean(manifest) || (Boolean(project.entry) && Boolean(project.definedBy)) || loadTest !== undefined
    if (!runnable) {
      skipped.push(project.name)
      continue
    }
    const at = endpoints.find((e) => e.kind !== 'schedule') ?? project.entry ?? { file: project.files[0]!.path, line: 1 }
    const language = project.language === 'java' ? 'Java' : 'Python'
    const apis = endpoints.filter((e) => e.kind === 'http' || e.kind === 'grpc').length
    const evidence = `${language} source in ${project.dir || 'the repository root'}${apis ? ` with ${apis} API(s)` : ''}`
    const onlyConsumes = apis === 0 && project.gateway.length === 0 && endpoints.some((e) => (e.kind === 'message' && !e.task) || e.kind === 'schedule')
    const code = { language: project.language, endpoints: apis, file: at.file, line: at.line }
    const detectedType = loadTest ? 'client' : project.gateway.length > 0 ? 'api_gateway' : onlyConsumes ? 'worker' : 'service'
    const component: DetectedComponent = manifest ?? {
      key: `code:${project.id}`, name: project.name, type: detectedType,
      source: { file: at.file, line: at.line, detector: 'source', confidence: apis > 0 ? 0.9 : 0.7, evidence },
    }
    component.code = code
    if (manifest) {
      if (component.type === 'service' || !APPLICATION.test(component.type)) component.type = detectedType
      component.source = { ...component.source, confidence: Math.max(component.source.confidence, 0.9), evidence: `${component.source.evidence}; ${evidence}` }
    }
    components.set(component.key, component)
    const libraries: Service['libraries'] = new Map()
    for (const f of resolver.files) for (const i of f.imports) {
      const library = libraryOfModule(i.module) ?? i.names.map((n) => libraryOfModule(`${i.module}.${n}`)).find(Boolean)
      if (library && !libraries.has(library)) libraries.set(library, { evidence: `imports ${i.module}`, file: f.path, line: i.line, confidence: 0.7 })
    }
    for (const name of project.language === 'java' ? project.dependencies : []) {
      // Spring starters configure these without an import. A database driver alone proves nothing.
      const library = libraryOfArtifact(name)
      if (library && (library.kind === 'broker' || library.kind === 'external' || library.type === 'cache') && !libraries.has(library)) libraries.set(library, { evidence: `depends on ${name}`, file: project.definedBy!, line: 1, confidence: 0.5 })
    }
    // Memory-only databases and unspecific mappers are represented by the real product.
    if ([...libraries.keys()].some((l) => l.anyDatabase)) for (const l of [...libraries.keys()]) if (l.embedded || (l.type === 'relational_database' && !l.anyDatabase)) if ([...libraries.keys()].some((o) => o.anyDatabase === 'sql')) libraries.delete(l)
    services.push({ project, key: component.key, component, workerKey: component.key, timersKey: component.key, resolver, effects: new EffectReader(project, resolver), endpoints, libraries, names: new CodeNames(resolver) })
  }
  if (skipped.length > 0) notes.push(`not shown as services (nothing starts or serves requests): ${skipped.join(', ')}`)
  return services
}

const APPLICATION = /^(service|worker|client|api_gateway|serverless_function|scheduler)$/

function matches(project: Project, c: DetectedComponent): boolean {
  // `orders-stream` may only look like a stream by its name; source code settles it.
  if (!APPLICATION.test(c.type) && c.source.confidence > 0.6) return false
  if (c.build !== undefined && c.build === project.dir) return true
  if (project.aliases.has(normalizeName(c.name))) return true
  const image = c.provider?.split('@')[0]!.split('/').pop()!.split(':')[0]
  return image !== undefined && project.aliases.has(normalizeName(image))
}

/** The vendor behind Spring AI, from the installed starter. */
function modelVendor(service: Service, library: Library): Library {
  if (library.id !== 'ai-model') return library
  return [...service.project.dependencies].map(libraryOfArtifact).find((l) => l?.kind === 'external' && /^(openai|anthropic|gemini)$/.test(l.id)) ?? library
}

/** Prefer the component that carries the project's own name, then one that publishes a port. */
const rank = (project: Project, c: DetectedComponent): number => (project.aliases.has(normalizeName(c.name)) ? 4 : 0) + (c.public ? 2 : 0) + (c.build === project.dir ? 1 : 0)
