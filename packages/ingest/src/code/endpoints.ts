/** Where work enters a program: HTTP APIs, gRPC methods, message consumers, scheduled jobs. */
import type { AnnotationFact, CallFact, FileFacts, SymbolFact } from './facts'
import { lastSegment } from './facts'
import type { Project } from './projects'
import { describeTiming, withConfig } from './timing'
import { refKey, type Ref, type Resolver } from './resolver'

export interface Endpoint {
  kind: 'http' | 'grpc' | 'message' | 'schedule'
  /** `GET /owners/{ownerId}`, `consume orders`. */
  name: string
  method?: string
  path?: string
  /** Topic, queue, or task name (messages); service name (gRPC). */
  subject?: string
  /** All topics its function handles, when there are several. */
  shared?: string[]
  /** Celery-style tasks run in a separate worker process. */
  task?: boolean
  handler?: Ref
  /** More functions a file-level loop runs. */
  also?: Ref[]
  /** How often a scheduled job or background loop runs: `every 5 minutes`. */
  timing?: string
  /** A loop in the code, not a job handed to a scheduler. */
  loop?: boolean
  file: string
  line: number
}

const HTTP_METHODS = /^(GET|POST|PUT|DELETE|PATCH|HEAD|OPTIONS)$/
const SPRING_MAPPING = /^(Get|Post|Put|Delete|Patch|Request)Mapping$/
const CLIENT_INTERFACE = /^(FeignClient|HttpExchange|RegisterRestClient)$/
const LISTENER = /^(KafkaListener|RabbitListener|JmsListener|SqsListener|PulsarListener|StreamListener|Incoming)$/
const VIEW_METHODS: Readonly<Record<string, string>> = { get: 'GET', post: 'POST', put: 'PUT', patch: 'PATCH', delete: 'DELETE', list: 'GET', create: 'POST', retrieve: 'GET', update: 'PUT', partial_update: 'PATCH', destroy: 'DELETE' }

export function joinPath(...parts: (string | undefined)[]): string {
  const joined = parts.filter((p): p is string => Boolean(p)).map((p) => `/${p}`).join('').replace(/\/{2,}/g, '/')
  return joined.length > 1 ? joined.replace(/\/$/, '') : '/'
}

/** Method and path declared by a Spring / JAX-RS / Micronaut method annotation set. */
export function javaMapping(annotations: readonly AnnotationFact[]): { methods: string[]; path: string; line: number } | undefined {
  const spring = annotations.find((a) => SPRING_MAPPING.test(a.name) || /^(Get|Post|Put|Delete|Patch)Exchange$/.test(a.name))
  if (spring) {
    const verb = spring.name.replace(/(Mapping|Exchange)$/, '').toUpperCase()
    const explicit = spring.references.map(lastSegment).filter((r) => HTTP_METHODS.test(r))
    return { methods: verb === 'REQUEST' ? (explicit.length ? explicit : ['ANY']) : [verb], path: pathString(spring), line: spring.line }
  }
  const jax = annotations.find((a) => HTTP_METHODS.test(a.name))
  if (jax) return { methods: [jax.name], path: pathString(annotations.find((a) => a.name === 'Path')), line: jax.line }
  const micronaut = annotations.find((a) => /^(Get|Post|Put|Delete|Patch)$/.test(a.name))
  return micronaut ? { methods: [micronaut.name.toUpperCase()], path: pathString(micronaut), line: micronaut.line } : undefined
}

/** `produces = "text/html"` next to the path. `pets/visits` has the same shape, so only real families count. */
const MEDIA_TYPE = /^(application|audio|font|image|message|model|multipart|text|video|\*)\//
const pathString = (a: AnnotationFact | undefined): string => a?.strings.find((s) => !MEDIA_TYPE.test(s)) ?? ''

const annotationsOf = (file: FileFacts, id: string): AnnotationFact[] => file.annotations.filter((a) => a.on === id)

/** Prefixes added where a FastAPI router or Flask blueprint is created and mounted. */
class RouterPrefixes {
  private readonly mounts: { parentFile: FileFacts; parent: string; childFile: FileFacts; child: string; prefix: string }[] = []
  private readonly paths = new Map<string, string>()

  constructor(files: readonly FileFacts[], resolver: Resolver) {
    for (const f of files) for (const b of f.bindings) if (b.path && !this.paths.has(b.name)) this.paths.set(b.name, b.path)
    for (const file of files) {
      for (const call of file.calls) {
        const verb = lastSegment(call.callee)
        if (!/^(include_router|register_blueprint|mount)$/.test(verb) || !call.callee.includes('.')) continue
        const child = call.references.map((ref) => resolver.locate(file, ref)).find((at) => at !== undefined)
        if (child) this.mounts.push({ parentFile: file, parent: call.callee.split('.')[0]!, childFile: child.file, child: child.name, prefix: this.prefixOf(call) })
      }
    }
  }

  private prefixOf(call: CallFact): string {
    return call.strings.find((s) => s.startsWith('/')) ?? call.references.map((r) => this.paths.get(lastSegment(r))).find(Boolean) ?? ''
  }

  of(file: FileFacts, router: string, seen: readonly string[] = []): string {
    const key = `${file.path}#${router}`
    if (seen.includes(key)) return ''
    const created = file.bindings.find((b) => b.name === router && b.from && /(^|\.)(APIRouter|Blueprint)$/.test(b.from))
    const constructor = created ? file.calls.find((c) => c.line === created.line && c.callee === created.from) : undefined
    const own = constructor ? this.prefixOf(constructor) : ''
    const mount = this.mounts.find((m) => m.childFile === file && m.child === router && !(m.parentFile === file && m.parent === router))
    return joinPath(mount ? this.of(mount.parentFile, mount.parent, [...seen, key]) : '', mount?.prefix, own).replace(/^\/$/, '')
  }
}

/** The gRPC service a class implements, directly or through a base class in the same file. */
function grpcServiceOf(file: FileFacts, symbol: SymbolFact, depth = 0): string | undefined {
  for (const base of symbol.bases ?? []) {
    const service = /^(\w+?)(Servicer|Grpc|ImplBase)$/.exec(base)?.[1]
    if (service && service !== 'Health') return service
    const parent = depth < 5 ? file.symbols.find((s) => s.kind === 'class' && s.name === base && s !== symbol) : undefined
    const inherited = parent && grpcServiceOf(file, parent, depth + 1)
    if (inherited) return inherited
  }
  return undefined
}

export function findEndpoints(project: Project, resolver: Resolver): Endpoint[] {
  const found: Endpoint[] = []
  const configured = (text: string): string => {
    const key = /^[$#]\{([^}:]+)(?::([^}]*))?\}$/.exec(text)
    return key ? (project.config.find((c) => c.key === key[1])?.value || key[2] || key[1]!) : text
  }
  const http = (method: string, path: string, handler: Ref | undefined, file: string, line: number) =>
    found.push({ kind: 'http', name: `${method} ${path}`, method, path, ...(handler ? { handler } : {}), file, line })
  const message = (subject: string, handler: Ref | undefined, file: string, line: number, task = false) =>
    found.push({ kind: 'message', name: `${task ? 'task' : 'consume'} ${subject}`, subject, ...(task ? { task } : {}), ...(handler ? { handler } : {}), file, line })
  /** One entry per topic, also when one function handles several. */
  const listen = (topics: string[], handler: Ref | undefined, file: string, line: number): void => {
    for (const topic of topics) {
      message(topic, handler, file, line)
      if (topics.length > 1) found[found.length - 1]!.shared = topics
    }
  }
  const prefixes = new RouterPrefixes(project.files, resolver)

  for (const file of project.files) {
    for (const symbol of file.symbols) {
      const ref = { file, symbol }
      const annotations = annotationsOf(file, symbol.id)
      const service = symbol.kind === 'class' ? grpcServiceOf(file, symbol) : undefined
      if (service && service !== 'Health') {
        for (const m of file.symbols) {
          if (m.parent !== symbol.id || m.kind !== 'function' || /^(_|Check$|Watch$)/.test(m.name) || m.name === symbol.name) continue
          if (file.language === 'python' ? !/^[A-Z]/.test(m.name) : !annotationsOf(file, m.id).some((a) => a.name === 'Override')) continue
          const method = m.name[0]!.toUpperCase() + m.name.slice(1)
          // A test double next to the real implementation answers the same calls.
          if (found.some((e) => e.kind === 'grpc' && e.name === `${service}/${method}`)) continue
          found.push({ kind: 'grpc', name: `${service}/${method}`, method, subject: service, handler: { file, symbol: m }, file: file.path, line: m.line })
        }
      }
      if (symbol.kind !== 'function') continue

      if (file.language === 'java') {
        const owner = resolver.classOf(file, symbol.parent)
        const onClass = owner ? annotationsOf(file, owner.symbol.id) : []
        const mapping = javaMapping(annotations)
        if (mapping && !onClass.some((a) => CLIENT_INTERFACE.test(a.name))) {
          const prefix = pathString(onClass.find((a) => /^(RequestMapping|Path|Controller)$/.test(a.name) && (a.name !== 'Controller' || a.strings.some((s) => s.startsWith('/')))))
          for (const method of mapping.methods) http(method, joinPath(project.contextPath, prefix, mapping.path), ref, file.path, mapping.line)
        }
      }
      for (const a of annotations) {
        const verb = lastSegment(a.name)
        if (file.language === 'python' && a.name.includes('.')) {
          const path = a.strings.find((s) => s === '' || s.startsWith('/'))
          const methods = /^(get|post|put|delete|patch)$/.test(verb) ? [verb.toUpperCase()] : /^(route|api_route)$/.test(verb) ? a.strings.filter((s) => HTTP_METHODS.test(s)) : undefined
          if (methods && path !== undefined) {
            const full = joinPath(prefixes.of(file, a.name.split('.')[0]!), path)
            for (const method of methods.length ? methods : ['GET']) http(method, full, ref, file.path, a.line)
          }
        }
        if (LISTENER.test(a.name) || /^(subscriber|agent)$/.test(verb)) {
          const topics = a.subjects ?? a.strings.filter((s) => !/group/i.test(s)).slice(0, 1) // e.g. nested `@Queue(…)`
          listen(topics.length ? topics.map(configured) : [symbol.name], ref, file.path, a.line)
        }
        const isTask = verb === 'shared_task' || (verb === 'task' && (a.name === 'task' || resolver.libraryOfReference(file, undefined, a.name.split('.')[0]!)?.kind === 'broker'))
        if (file.language === 'python' && isTask) message(symbol.name, ref, file.path, a.line, true)
      }
    }

    const isUrlconf = /(^|\/)urls\.py$/.test(file.path)
    for (const call of file.calls) {
      const verb = lastSegment(call.callee)
      const target = (path: string): Ref | undefined => {
        const origin = resolver.resolvePath(file, call.in, path.replace(/\.as_view\(?\)?$/, ''))
        return origin?.kind === 'function' || origin?.kind === 'class' ? origin.ref : undefined
      }
      const handler = () => [...call.references].reverse().map(target).find(Boolean) ?? call.closures.map((c) => resolver.symbol(file, c)).find(Boolean)
      if (isUrlconf && /^(path|re_path|url)$/.test(call.callee) && call.strings.length > 0 && !call.references.some((r) => r.startsWith('include'))) {
        const view = handler()
        if (!view) continue
        const path = joinPath(djangoPrefix(file, project.files), call.strings[0]!.replace(/^\^|\$$/g, ''))
        addView(view, path, call.line)
      } else if (/^(add_url_rule|add_api_route|add_route)$/.test(verb) && call.strings.some((s) => s.startsWith('/'))) {
        const methods = call.strings.filter((s) => HTTP_METHODS.test(s))
        for (const method of methods.length ? methods : ['GET']) http(method, joinPath(prefixes.of(file, call.callee.split('.')[0]!), call.strings.find((s) => s.startsWith('/'))), handler(), file.path, call.line)
      } else if (verb === 'register' && isUrlconf && call.strings.length > 0) {
        const view = handler()
        if (view) addView(view, joinPath(djangoPrefix(file, project.files), call.strings[0]), call.line)
      } else if (file.language === 'java' && /^(GET|POST|PUT|DELETE|PATCH|get|post|put|delete|patch)$/.test(verb) && call.strings[0]?.startsWith('/') && (call.closures.length > 0 || call.references.length > 0)) {
        const receiver = resolver.resolvePath(file, call.in, call.callee.split('.').slice(0, -1).join('.'))
        if (receiver?.kind === 'library' && receiver.library.kind === 'web') http(verb.toUpperCase(), joinPath(project.contextPath, call.strings[0]), handler(), file.path, call.line)
      } else if (/^(KafkaConsumer|AIOKafkaConsumer|basic_consume|subscribe)$/.test(verb) && call.strings.length > 0) {
        const library = resolver.resolveCall(file, call).library
        if (library?.kind === 'broker') listen(call.subjects ?? [call.strings.find((s) => !/[:\s]/.test(s)) ?? 'messages'], handler() ?? resolver.symbol(file, call.in), file.path, call.line)
      }
    }

    function addView(view: Ref, path: string, line: number): void {
      if (view.symbol.kind === 'function') return void http('ANY', path, view, file.path, line)
      const methods = view.file.symbols.filter((m) => m.parent === view.symbol.id && m.name in VIEW_METHODS)
      for (const m of methods) http(VIEW_METHODS[m.name]!, path, { file: view.file, symbol: m }, file.path, line)
      if (methods.length === 0) http('ANY', path, view, file.path, line)
    }
  }
  found.push(...findTimers(project, resolver))
  const seen = new Set<string>()
  return found.filter((e) => {
    const key = `${e.kind} ${e.name} ${e.task ?? ''}`
    return seen.has(key) ? false : (seen.add(key), true)
  })
}

const SCHEDULERS = /^(apscheduler|celery|schedule|huey|rocketry|org\.quartz|org\.springframework\.scheduling|java\.util\.(Timer|concurrent)|io\.quarkus\.scheduler)(\.|$)/
const GENERIC_NAME = /^(main|run|start|loop|_?run_?(loop|forever)|execute|call|handle|__init__)$/

/** Scheduled jobs and background loops, one entry per function they run. */
function findTimers(project: Project, resolver: Resolver): Endpoint[] {
  const byHandler = new Map<string, Endpoint>()
  const names = new Set<string>()
  const setting = (key: string): string | undefined => {
    const value = project.config.find((c) => c.key === key)?.value
    return /^\$\{[^}:]+:([^}]*)\}$/.exec(value ?? '')?.[1] ?? (value?.startsWith('${') ? undefined : value)
  }
  const functionOf = (ref: Ref): Ref | undefined => {
    if (ref.symbol.kind !== 'class') return ref
    const method = ref.file.symbols.find((s) => s.parent === ref.symbol.id && /^(run|execute|executeInternal|call|__call__)$/.test(s.name))
    return method && { file: ref.file, symbol: method }
  }
  const taskNamed = (name: string): Ref | undefined => {
    const parts = name.split('.')
    const wanted = parts.pop()!
    const all = project.files.flatMap((file) => file.symbols.filter((s) => s.kind === 'function' && (s.name === wanted || file.annotations.some((a) => a.on === s.id && a.strings.includes(name)))).map((symbol) => ({ file, symbol })))
    return all.find((t) => t.file.path.replace(/\.py$/, '').replace(/\//g, '.').endsWith(parts.join('.'))) ?? all[0]
  }
  for (const file of project.files) {
    for (const timer of file.timers) {
      const known = Object.keys(timer.timing).length > 0
      if (!known && !timer.loop && !file.imports.some((i) => SCHEDULERS.test(i.module))) continue
      const refs = [
        resolver.symbol(file, timer.on),
        ...timer.closures.map((id) => resolver.symbol(file, id)),
        ...timer.handlers.map((path) => {
          const origin = resolver.resolvePath(file, timer.in, path)
          return origin?.kind === 'function' || origin?.kind === 'class' ? origin.ref : undefined
        }),
        timer.task ? taskNamed(timer.task) : undefined,
      ].flatMap((ref) => (ref ? [functionOf(ref) ?? ref] : []))
      const [handler, ...also] = [...new Map(refs.map((ref) => [refKey(ref), ref])).values()]
      if (!handler && timer.loop && !timer.on && timer.handlers.length === 0) continue
      const symbol = handler?.symbol
      const owner = handler && resolver.classOf(handler.file, symbol!.parent)?.symbol.name
      const module = file.path.split('/').pop()!.replace(/\.\w+$/, '')
      const inline = symbol?.kind === 'closure'
      const base = inline ? (resolver.symbol(file, timer.in)?.symbol.name ?? module) : symbol ? (GENERIC_NAME.test(symbol.name) ? (owner && owner !== 'Command' ? owner : module) : symbol.name) : (timer.task ?? timer.handlers[0] ?? module).split('.').pop()!
      const timing = describeTiming(withConfig(timer.timing, setting))
      const key = handler ? refKey(handler) : `${file.path} ${base}`
      const previous = byHandler.get(key)
      if (previous) {
        if (!previous.timing!.split('; ').includes(timing)) previous.timing += `; ${timing}`
        continue
      }
      const name = names.has(base) ? `${base} (${module})` : base
      names.add(name)
      byHandler.set(key, { kind: 'schedule', name, timing, ...(timer.loop ? { loop: true } : {}), ...(handler ? { handler } : {}), ...(also.length ? { also } : {}), file: file.path, line: timer.line })
    }
  }
  return [...byHandler.values()]
}

/** `path("orders/", include("orders.urls"))` in another urls.py. */
function djangoPrefix(file: FileFacts, files: readonly FileFacts[], depth = 0): string {
  const module = file.path.replace(/\.py$/, '').replace(/\//g, '.')
  for (const other of files) {
    if (other === file || !/(^|\/)urls\.py$/.test(other.path) || depth > 4) continue
    const include = other.calls.find((c) => c.callee === 'include' && c.strings[0] && (module === c.strings[0] || module.endsWith(`.${c.strings[0]}`)))
    const mount = include && other.calls.find((c) => /^(path|re_path|url)$/.test(c.callee) && c.references.some((r) => r.startsWith('include')) && c.line <= include.line && include.line - c.line <= 2 && c.strings.length > 0 && other.calls.filter((x) => x.callee === 'include' && x.line === include.line).length === 1)
    if (mount) return joinPath(djangoPrefix(other, files, depth + 1), mount.strings[0]!.replace(/^\^/, ''))
  }
  return ''
}
