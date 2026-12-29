/** What a call does outside the process: query a store, publish, call another service. */
import type { AnnotationFact, BindingFact, CallFact, FileFacts, UrlFact } from './facts'
import { lastSegment, urlsIn } from './facts'
import { javaMapping } from './endpoints'
import { libraryById, type Library } from './libraries'
import type { Project } from './projects'
import type { QueryFact } from './queries'
import type { Ref, Resolver } from './resolver'

/** Where an HTTP call goes, as far as the code says. */
export type Destination =
  | { kind: 'host'; host: string; port?: number }
  /** Only a setting or variable name is known: `PAYMENT_SERVICE_URL` → `payment`. */
  | { kind: 'name'; name: string; from: string }

export type Effect = { file: string; line: number; label: string } & (
  | { kind: 'store'; library: Library; query?: QueryFact }
  | { kind: 'external'; library: Library }
  | { kind: 'publish'; library: Library; topic?: string; task?: Ref }
  | { kind: 'http'; method: string; path?: string; destination?: Destination }
  | { kind: 'grpc'; service: string; method: string }
)

const PUBLISH = /^(send|produce|publish|basic_publish|send_and_wait|convertAndSend|convertSendAndReceive|send_message|sendMessage|send_messages|enqueue|put_record|putRecord|send_task|sendDefault)$/
/** Creating a client or handle is not yet a call to the outside. */
const NOT_A_CALL = /^(connect|acquire|create_engine|builder|build|close|cursor|getOptionalValue|opsFor\w+|getResource|collection|get_collection)$/
/** Builds or unpacks a statement in memory, or only closes a unit of work: not a step worth showing. */
const IN_MEMORY = /^(where|order_by|offset|limit|desc|asc|select_from|join|outerjoin|options|group_by|having|returning|label|in_|is_|like|ilike|model_\w+|sqlmodel_update|begin|atomic|commit|rollback|astimezone|total_seconds|isoformat|flush|refresh|transaction|ifPresent\w*|isPresent|isEmpty|orElse\w*|forEach)$/
/** For these clients only some methods reach the service; the rest fill in a message. */
const SENDS: Readonly<Record<string, RegExp>> = { smtp: /^send/i, 'ai-model': /^(prompt|embed|call|stream)$/ }
/** Methods every Django model or manager has, even when a project overrides them. */
const ORM_METHOD = /^a?(save|delete|create|get|update|filter|exclude|all|first|last|count|exists|get_or_create|update_or_create|bulk_\w+|values|values_list|aggregate|annotate|order_by|latest|earliest|execute|add|set|clear|remove)$/
/** Standard library calls: a query result passed to them is data, not a connection. */
const IN_PROCESS = /^(json|logging|log|logger|asyncio|math|time|copy|pickle|re|os|sys|uuid|hashlib|base64|itertools|functools|datetime)\./
const HTTP_VERB = /^(get|post|put|patch|delete|head|request|send|urlopen|stream|exchange|execute|uri|retrieve|newCall|(get|post|put|patch)For\w+)$/i
const ADDRESS_SUFFIX = /[_-]?(base[_-]?url|base[_-]?uri|api[_-]?url|service[_-]?(url|uri|host|addr|address|endpoint)|url|uri|host(name)?|addr(ess)?|endpoint|server)$/i

/** `PAYMENT_SERVICE_URL`, `paymentServiceUrl` → `payment`. Undefined when nothing specific is left. */
export function serviceNameOf(setting: string): string | undefined {
  if (!ADDRESS_SUFFIX.test(setting)) return undefined
  const name = setting.replace(ADDRESS_SUFFIX, '').replace(/([a-z])([A-Z])/g, '$1-$2').replace(/_/g, '-').toLowerCase().replace(/^-+|-+$/g, '')
  return name.length > 2 && !/^(api|base|service|app|server|backend|external|remote|default|request|target|http|root|my|the|full|image|avatar|callback|redirect|webhook|database|db|token)$/.test(name) ? name : undefined
}

export class EffectReader {
  private readonly urlsByName = new Map<string, { url: UrlFact; file: FileFacts }[]>()
  private readonly settingsByName = new Map<string, string>()
  private readonly configKeys = new Map<string, string>()
  private readonly stubs = new Map<string, string>()
  private readonly project: Project
  private readonly resolver: Resolver

  constructor(project: Project, resolver: Resolver) {
    this.project = project
    this.resolver = resolver
    for (const file of resolver.files) {
      for (const url of file.urls) if (url.boundTo) this.urlsByName.set(url.boundTo, [...(this.urlsByName.get(url.boundTo) ?? []), { url, file }])
      for (const s of file.settings) if (s.boundTo) this.settingsByName.set(s.boundTo, s.name)
      for (const b of file.bindings) {
        if (b.configKey) this.configKeys.set(b.name, b.configKey)
        const stub = /(\w+)Grpc\.new\w*Stub/.exec(b.from ?? '')?.[1] ?? /(\w+)Stub$/.exec(b.from ?? '')?.[1] ?? /^(\w+)Grpc$/.exec(b.type ?? '')?.[1]
        if (stub && stub !== 'Health') this.stubs.set(b.name, stub)
      }
    }
  }

  /** Effects of the calls written directly in one function (or at file level). Order follows the code. */
  read(file: FileFacts, calls: readonly CallFact[]): { effects: Effect[]; targets: Map<CallFact, Ref[]> } {
    const effects: Effect[] = []
    const targets = new Map<CallFact, Ref[]>()
    const requests = new Map<string, CallFact[]>()
    for (const call of calls) {
      const at = { file: file.path, line: call.line }
      const name = lastSegment(call.callee)
      const receiver = call.callee.split('.').slice(0, -1).join('.')

      const service = this.stubs.get(lastSegment(receiver))
      if (service && !/^(with|shutdown|close|getChannel)/.test(name)) {
        const method = name[0]!.toUpperCase() + name.slice(1)
        effects.push({ ...at, kind: 'grpc', service, method, label: `${service}/${method}` })
        continue
      }
      if (/^(delay|apply_async|s|si)$/.test(name) && receiver) {
        const task = this.resolver.resolvePath(file, call.in, receiver)
        if (task?.kind === 'function' && task.ref.file.annotations.some((a) => a.on === task.ref.symbol.id && /(^|\.)(shared_)?task$/.test(a.name))) {
          effects.push({ ...at, kind: 'publish', library: libraryById('celery'), topic: task.ref.symbol.name, task: task.ref, label: `queue ${task.ref.symbol.name}` })
          continue
        }
      }

      const resolved = this.resolver.resolveCall(file, call)
      let library = resolved.library
      if (!library && resolved.targets.length === 0 && !IN_PROCESS.test(call.callee)) {
        // `queries.get_all(self.connection)`: the connection is passed along.
        library = call.references.map((ref) => this.resolver.libraryOfReference(file, call.in, ref)).find((l) => l?.kind === 'store')
      }
      if (resolved.targets.length > 0) targets.set(call, resolved.targets)
      if (!library) continue
      if (library.kind === 'http') {
        const client = resolved.owner ? this.clientInterface(resolved.owner, name) : undefined
        if (client) effects.push({ ...at, kind: 'http', ...client, label: `${client.method} ${client.path ?? ''}`.trim() })
        else {
          const key = `${call.in ?? ''}:${call.line}`
          requests.set(key, [...(requests.get(key) ?? []), call])
        }
        continue
      }
      // Creating a client or building a statement is not yet a call to the outside.
      if (!receiver || /^[A-Z]/.test(name) || NOT_A_CALL.test(name)) continue
      if (IN_MEMORY.test(name) || /(^|\.)func$/.test(receiver) || this.continues(receiver)) continue
      if (SENDS[library.id] && !SENDS[library.id]!.test(name)) continue
      if (library.id === 'sql-mapper' && file.language === 'python' && !resolved.owner && !ORM_METHOD.test(name)) {
        // `profile.send_report()`: a method the project wrote on its model, not a query of its own.
        const own = this.resolver.methodsOn(library, name)
        if (own.length === 1) targets.set(call, own)
        if (own.length > 0) continue
      }
      if (library.kind === 'store') {
        const query = this.queryOf(file, call, resolved.owner)
        effects.push({ ...at, kind: 'store', library, label: name, ...(query ? { query } : {}) })
      }
      else if (library.kind === 'external') effects.push({ ...at, kind: 'external', library, label: name })
      else if (library.kind === 'broker' && PUBLISH.test(name)) {
        const names = call.strings.filter((s) => s && !/[\s{}]/.test(s))
        const topic = this.configured(library.id === 'rabbitmq' ? names[names.length - 1] : names[0])
        effects.push({ ...at, kind: 'publish', library, ...(topic ? { topic } : {}), label: `publish${topic ? ` ${topic}` : ''}` })
      }
    }
    for (const group of requests.values()) {
      const effect = this.request(file, group)
      if (effect) effects.push(effect)
    }
    return { effects: effects.sort((a, b) => a.line - b.line), targets }
  }

  /** What a database call runs: its SQL, a statement kept under a name, the SQL declared on the method, or the call as written. */
  private queryOf(file: FileFacts, call: CallFact, owner: Ref | undefined): QueryFact | undefined {
    if (call.sql) return call.sql
    for (const name of call.statementNames ?? []) {
      const query = this.namedStatement(file, call, name)
      if (query) return query
    }
    const method = owner?.file.symbols.find((s) => s.parent === owner.symbol.id && s.name === lastSegment(call.callee))
    const declared = method && owner?.file.annotations.find((a) => a.on === method.id && a.sql)
    return declared?.sql ?? call.code
  }

  private namedStatement(file: FileFacts, call: CallFact, name: string): QueryFact | undefined {
    const here = file.bindings.filter((b) => b.name === name)
    // The nearest assignment above the call, in the same function.
    const local = here.filter((b) => b.query && b.in === call.in && b.line <= call.line).pop()
    if (local) return local.query
    // A parameter or variable of the function hides a constant of the same name.
    if (call.in !== undefined && here.some((b) => b.in === call.in)) return undefined
    const isShared = (f: FileFacts, b: BindingFact) => b.name === name && b.query !== undefined && (b.in === undefined || f.symbols.find((s) => s.id === b.in)?.kind === 'class')
    const own = here.filter((b) => isShared(file, b))
    if (own.length > 0) return own.length === 1 ? own[0]!.query : undefined
    // Constants from another file: only when the name means one thing in the whole program.
    const elsewhere = this.resolver.files.flatMap((f) => f.bindings.filter((b) => isShared(f, b)))
    return elsewhere.length === 1 && /^[A-Z][A-Z0-9_]+$/.test(name) ? elsewhere[0]!.query : undefined
  }

  /** `repository.findById().orElseThrow` handles the result of a call that is already listed. */
  private continues(receiver: string): boolean {
    if (!receiver.endsWith('()')) return false
    const inner = receiver.slice(0, -2)
    return inner.includes('.') && !NOT_A_CALL.test(lastSegment(inner)) && !/^[A-Z]/.test(lastSegment(inner))
  }

  private configured(text: string | undefined): string | undefined {
    const key = text ? /^[$#]\{([^}:]+)(?::([^}]*))?\}$/.exec(text) : null
    return key ? this.project.config.find((c) => c.key === key[1])?.value || key[2] || key[1] : text
  }

  /** A declarative client: `@FeignClient("orders") interface … { @GetMapping("/x") … }`. */
  private clientInterface(owner: Ref, methodName: string): { method: string; path?: string; destination?: Destination } | undefined {
    const { file, symbol } = owner
    const on = (id: string): AnnotationFact[] => file.annotations.filter((a) => a.on === id)
    const client = on(symbol.id).find((a) => /^(FeignClient|HttpExchange|RegisterRestClient)$/.test(a.name))
    if (!client) return undefined
    const method = file.symbols.find((s) => s.parent === symbol.id && s.name === methodName)
    const mapping = method ? javaMapping(on(method.id)) : undefined
    const url = client.strings.map((s) => this.configured(s) ?? s).flatMap((s) => urlsIn(s))[0]
    const named = this.configured(client.strings.find((s) => /^[\w$#{][\w.$#{}:-]*$/.test(s)))
    const destination: Destination | undefined = url ? { kind: 'host', host: url.host, ...(url.port ? { port: url.port } : {}) } : named ? { kind: 'host', host: named.toLowerCase() } : undefined
    return { method: mapping?.methods[0] ?? 'ANY', ...(mapping ? { path: `${url?.path ?? ''}${mapping.path || '/'}` } : {}), ...(destination ? { destination } : {}) }
  }

  /** One HTTP request, which may be written as a chain of several calls. */
  private request(file: FileFacts, group: readonly CallFact[]): Effect | undefined {
    const words = group.flatMap((c) => c.callee.split('.').map((p) => p.replace('()', '')))
    if (!group.some((c) => HTTP_VERB.test(lastSegment(c.callee)))) return undefined
    const refs = group.flatMap((c) => c.references)
    const explicit = refs.map(lastSegment).find((r) => /^(GET|POST|PUT|DELETE|PATCH)$/.test(r)) ?? group.flatMap((c) => c.strings).find((s) => /^(GET|POST|PUT|DELETE|PATCH)$/.test(s))
    const verb = [...words].reverse().map((w) => /^(get|post|put|patch|delete)(?=$|For)/i.exec(w)?.[1]).find(Boolean)
    const method = (explicit ?? verb ?? 'ANY').toUpperCase()

    const strings = group.flatMap((c) => c.strings)
    const direct = strings.flatMap((s) => urlsIn(s)).find((u) => u.host !== '{}')
    const relative = strings.map((s) => s.split('?')[0]!).map((s) => s.replace(/^\{\}/, '')).find((s) => /^\/?[\w{}\-./:<>]*$/.test(s) && s.includes('/') && !/^(application|text|image|multipart)\//.test(s) && !s.includes('://'))
    const known = direct ? { destination: toHost(direct), path: direct.path } : this.destinationOf(file, group, refs)
    // `uri(BASE + "vets")`: the last segment alone, appended to a known address.
    const segment = group.filter((c) => HTTP_VERB.test(lastSegment(c.callee))).flatMap((c) => c.strings).find((s) => /^[\w{}-]+$/.test(s) && !/^(GET|POST|PUT|DELETE|PATCH)$/.test(s))
    const suffix = direct ? '' : (relative ?? (known?.path.endsWith('/') ? segment : undefined) ?? '')
    const path = known?.path || suffix ? `${known?.path ?? ''}/${suffix}`.replace(/\/{2,}/g, '/').replace(/^(?!\/)/, '/') : undefined
    const trimmed = path && path.length > 1 ? path.replace(/\/$/, '') : path
    return {
      file: file.path, line: group[0]!.line, kind: 'http', method, label: `${method} ${trimmed ?? '(path set at run time)'}`,
      ...(trimmed ? { path: trimmed } : {}), ...(known?.destination ? { destination: known.destination } : {}),
    }
  }

  private destinationOf(file: FileFacts, group: readonly CallFact[], refs: readonly string[]): { destination: Destination; path: string } | undefined {
    const head = group[0]!.callee.split('.')[0]!.replace('()', '')
    const names = [...refs.map((r) => lastSegment(r.replace(/\(\)/g, ''))), head]
    // The client may be built elsewhere with a base URL: `AsyncClient(base_url=…)`.
    for (const binding of file.bindings) {
      if (binding.name !== head || !binding.from) continue
      const built = file.calls.find((c) => c.line === binding.line && c.callee === binding.from)
      if (built) names.push(...built.references.map(lastSegment))
    }
    for (const name of names) {
      const urls = this.urlsByName.get(name)?.filter((u) => /^(https?|lb|wss?)$/.test(u.url.scheme) && u.url.host !== '{}')
      const url = urls?.find((u) => u.file === file) ?? urls?.[0]
      if (url) return { destination: toHost(url.url), path: url.url.path }
      const key = this.configKeys.get(name)
      if (key) {
        const value = this.project.config.find((c) => c.key === key)?.value
        const configured = value ? urlsIn(value)[0] : undefined
        if (configured) return { destination: toHost(configured), path: configured.path }
        const fromKey = serviceNameOf(key.replace(/\./g, '-'))
        if (fromKey) return { destination: { kind: 'name', name: fromKey, from: key }, path: '' }
      }
      const setting = this.settingsByName.get(name) ?? name
      const service = serviceNameOf(setting)
      if (service) return { destination: { kind: 'name', name: service, from: setting }, path: '' }
    }
    // A module with exactly one address of its own talks to that address. An address inside another function says nothing.
    const hosts = [...new Map(file.urls.filter((u) => (u.in === undefined || u.in === group[0]!.in || file.symbols.find((s) => s.id === u.in)?.kind === 'class') && /^(https?|lb)$/.test(u.scheme) && u.host !== '{}').map((u) => [`${u.host}:${u.port ?? ''}`, u])).values()]
    return hosts.length === 1 ? { destination: toHost(hosts[0]!), path: hosts[0]!.path } : undefined
  }
}

const toHost = (url: Pick<UrlFact, 'host' | 'port'>): Destination => ({ kind: 'host', host: url.host, ...(url.port ? { port: url.port } : {}) })
