/**
 * The inside of one service: classes (or files of plain functions), their methods,
 * and what each method calls. Everything comes from the same facts as the system
 * diagram. Names, parameters, and line numbers only: no source text leaves here.
 */
import type { CodeCall, CodeMethod, CodeService, CodeUnit, CodeUnitRole } from '@artimus/aal-spec'
import type { Endpoint } from './endpoints'
import type { Effect } from './effects'
import { lastSegment, type CallFact, type FileFacts, type SymbolFact } from './facts'
import { refKey, type Ref, type Resolver } from './resolver'

const MAX_UNITS = 3000
const FILE_LEVEL = '(file level)'

/** Where an effect ends up, as component keys. */
export interface Reached {
  component?: string
  async?: boolean
  next?: { component: string; method: string }[]
  gap?: boolean
}

export interface CodeSource {
  components: string[]
  language: string
  resolver: Resolver
  endpoints: readonly Endpoint[]
  names: CodeNames
  read: (file: FileFacts, calls: readonly CallFact[]) => { effects: Effect[]; targets: Map<CallFact, Ref[]> }
  bodyOf: (ref: Ref) => CallFact[]
  injected: (ref: Ref) => Ref[]
  reach: (effect: Effect) => Reached
}

/** Ids for the classes and methods of one service: `OrderService`, `OrderService.create`. Stable as long as the names are. */
export class CodeNames {
  private readonly units = new Map<string, string>()
  private readonly methods = new Map<string, string>()
  private readonly resolver: Resolver

  constructor(resolver: Resolver) {
    this.resolver = resolver
    const uses = new Map<string, number>()
    for (const { symbols } of resolver.files) for (const s of symbols) if (s.kind === 'class') uses.set(s.name, (uses.get(s.name) ?? 0) + 1)
    const taken = new Set<string>()
    const unique = (base: string): string => {
      let id = base
      for (let n = 2; taken.has(id); n++) id = `${base}~${n}`
      taken.add(id)
      return id
    }
    for (const file of resolver.files) {
      for (const symbol of file.symbols) if (symbol.kind === 'class') this.units.set(refKey({ file, symbol }), unique(uses.get(symbol.name)! > 1 ? `${symbol.name} (${file.path})` : symbol.name))
      for (const symbol of file.symbols) if (symbol.kind === 'function') this.methods.set(refKey({ file, symbol }), unique(`${this.unitOf({ file, symbol })}.${this.labelOf(file, symbol)}`))
    }
  }

  /** Its class, or its file. */
  unitOf({ file, symbol }: Ref): string {
    const owner = this.resolver.classOf(file, symbol.id)
    return owner ? this.units.get(refKey(owner))! : file.path
  }

  /** Functions written inside a function: `outer.inner`. */
  labelOf(file: FileFacts, symbol: SymbolFact): string {
    const parent = this.resolver.symbol(file, symbol.parent)?.symbol
    return parent?.kind === 'function' ? `${this.labelOf(file, parent)}.${symbol.name}` : symbol.name
  }

  /** The method, or the one an inline function is written in. */
  methodOf(ref: Ref): string | undefined {
    for (let at: Ref | undefined = ref; at; at = this.resolver.symbol(at.file, at.symbol.parent)) {
      if (at.symbol.kind === 'function') return this.methods.get(refKey(at))
      if (at.symbol.kind === 'class') return undefined
    }
    return `${ref.file.path}.${FILE_LEVEL}`
  }
}

const CONTROLLER = /^(RestController|Controller|ControllerAdvice|RestControllerAdvice)$/
const DATA_CLASS = /^(Repository|Mapper|Dao)$/
const LOGIC_CLASS = /^(Service|ApplicationScoped|Singleton|Component)$/
const CLIENT_CLASS = /^(FeignClient|HttpExchange|RegisterRestClient)$/
const CONFIG_CLASS = /^(Configuration|ConfigurationProperties|SpringBootApplication|AutoConfiguration|Enable\w+)$/
const CONFIG_BASE = /^(BaseSettings|AppConfig|WebSecurityConfigurerAdapter|WebMvcConfigurer)$/
const CONFIG_FILE = /(^|\/)(config|settings|conf|setup|manage|wsgi|asgi)\.py$/
/** Written for the language or a framework, not for this program. */
const PLUMBING = /^(equals|hashCode|toString|compareTo|canEqual|__\w+__)$/

export function buildCodeMap(source: CodeSource): CodeService {
  const { resolver, names } = source
  const entries = new Map<string, string[]>()
  const entryUnits = new Set<string>()
  for (const e of source.endpoints) {
    for (const ref of [e.handler, ...(e.also ?? [])]) {
      if (!ref) continue
      entryUnits.add(names.unitOf(ref))
      const method = names.methodOf(ref)
      if (method) entries.set(method, [...new Set([...(entries.get(method) ?? []), e.name])])
    }
  }
  // A call to one of these names that leads nowhere may be a call into this program.
  const written = new Set(resolver.files.flatMap((f) => f.symbols.filter((s) => s.kind === 'function' && !s.accessor && !PLUMBING.test(s.name)).map((s) => s.name)))

  /** What each class reaches itself, by kind. */
  const kinds = new Map<string, Set<Effect['kind']>>()
  const note = (unit: string, kind: Effect['kind']): void => void kinds.set(unit, (kinds.get(unit) ?? new Set()).add(kind))
  /** Calls through a repository or client interface: the class is a step of its own, though its method has no body here. */
  const through = new Map<string, { owner: Ref; name: string; declared: boolean; calls: Map<string, CodeCall> }>()

  const callsOf = (file: FileFacts, unit: string, calls: readonly CallFact[], before: readonly CodeCall[]): CodeCall[] => {
    const { effects, targets } = source.read(file, calls)
    const via = new Map<Effect, string>()
    const passed = new Set<CallFact>()
    for (const call of calls) {
      const { owner, library, targets: found } = resolver.resolveCall(file, call)
      const name = lastSegment(call.callee)
      if (!owner || !library || names.unitOf(owner) === unit) continue
      const effect = effects.find((e) => e.line === call.line && !via.has(e) && (e.kind === 'http' || e.label === name))
      if (!effect) continue
      const declared = found[0] && names.methodOf(found[0])
      const id = declared ?? `${names.unitOf(owner)}.${name}`
      through.set(id, through.get(id) ?? { owner, name, declared: declared !== undefined, calls: new Map() })
      via.set(effect, id)
      passed.add(call)
    }
    const reached = effects.map((effect): CodeCall => {
      const id = via.get(effect)
      if (id) {
        const step = through.get(id)!
        note(names.unitOf(step.owner), effect.kind)
        const found = step.owner.file.symbols.find((s) => names.methodOf({ file: step.owner.file, symbol: s }) === id) ?? step.owner.symbol
        step.calls.set(effect.label, { ...reachedBy(effect), line: lineOf(found) })
        return { line: effect.line, to: [id] }
      }
      note(unit, effect.kind)
      return reachedBy(effect)
    })
    const lines = new Set(effects.map((e) => e.line))
    const followed = calls.flatMap((call): CodeCall[] => {
      if (passed.has(call)) return []
      const to = [...new Set(chosen(call, targets.get(call) ?? []).flatMap((t) => names.methodOf(t) ?? []))]
      if (to.length > 0) return [{ line: call.line, to }]
      return !lines.has(call.line) && isGap(file, call) ? [{ line: call.line, gap: `${call.callee}()` }] : []
    })
    return [...before, ...[...reached, ...followed].filter((c) => c.to || c.reach || c.gap).sort((a, b) => a.line - b.line)]
  }

  const reachedBy = (effect: Effect): CodeCall => {
      const { component, async, next, gap } = source.reach(effect)
      if (component) return { line: effect.line, reach: { component, label: effect.label, ...(async ? { async } : {}), ...(next?.length ? { next } : {}) } }
      return { line: effect.line, ...(gap ? { gap: `${effect.label}: the address is decided at run time` } : {}) }
  }

  /** The name is one of ours, but nothing says what it is called on. */
  const isGap = (file: FileFacts, call: CallFact): boolean => {
    if (!written.has(lastSegment(call.callee)) || !/^[A-Za-z_][\w.]{0,59}$/.test(call.callee) || !call.callee.includes('.')) return false
    const { targets, library, owner } = resolver.resolveCall(file, call)
    if (targets.length > 0 || library || owner) return false
    const head = call.callee.split('.')[0]!
    if (/^[A-Z]/.test(head) || file.imports.some((i) => i.names.includes(head))) return false
    // Declared as a type that is not ours, such as `List`.
    return !file.bindings.some((b) => b.name === head && b.type !== undefined && resolver.resolveType(file, b.type)?.kind !== 'class')
  }

  const units = new Map<string, CodeUnit>()
  const symbols = new Map<string, Ref>()
  const fileUnit = (file: FileFacts): CodeUnit => {
    const existing = units.get(file.path)
    if (existing) return existing
    const made: CodeUnit = { id: file.path, name: file.path.split('/').pop()!, kind: 'file', role: 'other', file: file.path, line: 1, methods: [] }
    units.set(file.path, made)
    return made
  }
  for (const file of resolver.files) {
    for (const symbol of file.symbols) {
      const ref = { file, symbol }
      if (symbol.kind === 'class') {
        const id = names.unitOf(ref)
        const bases = (symbol.bases ?? []).map((name) => {
          const origin = resolver.resolveType(file, name)
          const unit = origin?.kind === 'class' ? names.unitOf(origin.ref) : undefined
          return { name, ...(unit && unit !== id ? { unit } : {}) }
        })
        units.set(id, { id, name: symbol.name, kind: symbol.form ?? 'class', role: 'other', file: file.path, line: lineOf(symbol), ...(bases.length ? { bases } : {}), methods: [] })
        symbols.set(id, ref)
      } else if (symbol.kind === 'function') {
        const unit = units.get(names.unitOf(ref)) ?? fileUnit(file)
        const id = names.methodOf(ref)!
        const injected = source.injected(ref).flatMap((t): CodeCall[] => {
          const to = names.methodOf(t)
          return to ? [{ line: lineOf(symbol), to: [to] }] : []
        })
        const calls = callsOf(file, unit.id, source.bodyOf(ref), injected)
        const isAbstract = symbol.abstract || file.annotations.some((a) => a.on === symbol.id && /(^|\.)abstractmethod$/.test(a.name))
        const constructs = symbol.name === unit.name || symbol.name === '__init__'
        const minor = !entries.has(id) && calls.length === 0 && (symbol.accessor || PLUMBING.test(symbol.name) || constructs)
        unit.methods.push({
          id, name: names.labelOf(file, symbol), params: symbol.params ?? [], ...(symbol.returnType ? { returns: symbol.returnType } : {}), line: lineOf(symbol),
          ...(entries.has(id) ? { entry: entries.get(id)! } : {}), ...(isAbstract ? { abstract: true } : {}), ...(minor ? { minor: true } : {}), calls,
        })
      }
    }
    const id = `${file.path}.${FILE_LEVEL}`
    const calls = callsOf(file, file.path, file.calls.filter((c) => !c.in), []).filter((c) => !c.gap)
    if (calls.length > 0 || entries.has(id)) fileUnit(file).methods.push({ id, name: FILE_LEVEL, params: [], line: calls[0]?.line ?? 1, ...(entries.has(id) ? { entry: entries.get(id)! } : {}), calls })
  }

  for (const [id, step] of through) {
    const unit = units.get(names.unitOf(step.owner))!
    const calls = [...step.calls.values()]
    const declared = step.declared ? unit.methods.find((m) => m.id === id) : undefined
    if (declared) declared.calls.push(...calls)
    else unit.methods.push({ id, name: step.name, params: [], line: unit.line, inherited: true, calls })
  }

  // What the entry points lead to.
  const all = [...units.values()]
  const methods = new Map<string, { unit: CodeUnit; method: CodeMethod }>(all.flatMap((unit) => unit.methods.map((method) => [method.id, { unit, method }] as const)))
  const used = new Set<string>()
  const queue = [...entries.keys()]
  while (queue.length > 0) {
    const at = methods.get(queue.pop()!)
    if (!at || used.has(at.method.id)) continue
    used.add(at.method.id)
    for (const c of at.method.calls) queue.push(...(c.to ?? []))
  }

  const annotated = (ref: Ref | undefined, pattern: RegExp): boolean => ref !== undefined && ref.file.annotations.some((a) => a.on === ref.symbol.id && pattern.test(a.name))
  const roleOf = (unit: CodeUnit): CodeUnitRole => {
    const ref = symbols.get(unit.id)
    if (entryUnits.has(unit.id) || annotated(ref, CONTROLLER)) return 'entry'
    if (annotated(ref, CLIENT_CLASS)) return 'outside'
    if (annotated(ref, DATA_CLASS)) return 'data'
    const library = ref && resolver.libraryOfClass(ref)
    if (library?.kind === 'store') return 'data'
    if (annotated(ref, LOGIC_CLASS) && !annotated(ref, /^Component$/)) return 'logic'
    const own = kinds.get(unit.id) ?? new Set<Effect['kind']>()
    const outside = (['http', 'grpc', 'external', 'publish'] as const).some((k) => own.has(k))
    if (own.has('store') !== outside) return outside ? 'outside' : 'data'
    if (outside || annotated(ref, LOGIC_CLASS)) return 'logic'
    return unit.methods.some((m) => used.has(m.id) && !m.minor) ? 'logic' : 'other'
  }
  const minorOf = (unit: CodeUnit): CodeUnit['minor'] => {
    if (unit.role === 'entry' || unit.role === 'outside' || unit.methods.some((m) => m.calls.some((c) => c.reach))) return undefined
    const ref = symbols.get(unit.id)
    if (annotated(ref, CONFIG_CLASS) || ref?.symbol.bases?.some((b) => CONFIG_BASE.test(b)) || CONFIG_FILE.test(unit.file)) return 'config'
    if (unit.kind === 'file' || unit.kind === 'interface') return undefined
    return unit.methods.every((m) => m.minor) ? 'data' : undefined
  }
  for (const unit of all) unit.role = roleOf(unit)
  // An interface is for what its implementations are for.
  for (const unit of all.filter((u) => u.kind === 'interface' && u.role === 'other')) {
    const roles = new Set(all.filter((u) => u.role !== 'other' && u.bases?.some((b) => b.unit === unit.id)).map((u) => u.role))
    if (roles.size > 0) unit.role = roles.size === 1 && roles.has('data') ? 'data' : 'logic'
  }
  for (const unit of all) {
    const minor = minorOf(unit)
    if (minor) unit.minor = minor
  }
  const kept = all.length > MAX_UNITS ? [...all].sort((a, b) => Number(Boolean(a.minor)) - Number(Boolean(b.minor))).slice(0, MAX_UNITS) : all
  return { components: source.components, language: source.language, units: kept, ...(all.length > kept.length ? { dropped: all.length - kept.length } : {}) }
}

const lineOf = (symbol: SymbolFact): number => symbol.nameLine ?? symbol.line

/** Drops declarations whose implementation is also a candidate, and overloads that take a different number of arguments. */
function chosen(call: CallFact, targets: readonly Ref[]): Ref[] {
  const bodies = targets.filter((t) => !t.symbol.abstract)
  const candidates = bodies.length > 0 ? bodies : [...targets]
  if (candidates.length < 2 || call.args === undefined || candidates.some((t) => t.file.language !== 'java')) return candidates
  const fitting = candidates.filter((t) => (t.symbol.params?.length ?? 0) === call.args)
  return fitting.length > 0 ? fitting : candidates
}
