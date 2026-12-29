/**
 * Works out what a name in the code refers to: a library, a class, a function,
 * or a module of the same program. Follows imports, declared types, assignments,
 * injected dependencies, inheritance, and return types. When something cannot be
 * determined it stays unknown; nothing is guessed from common method names.
 */
import type { BindingFact, CallFact, FileFacts, SymbolFact } from './facts'
import { BOTO3_SERVICES, LIBRARIES, libraryById, libraryOfModule, type Library } from './libraries'

export interface Ref {
  file: FileFacts
  symbol: SymbolFact
}

export type Origin =
  | { kind: 'library'; library: Library }
  | { kind: 'class'; ref: Ref }
  | { kind: 'function'; ref: Ref }
  | { kind: 'module'; file: FileFacts }

export interface Resolution {
  /** Functions of this program the call may run. */
  targets: Ref[]
  library?: Library
  /** Class the method belongs to, when known (e.g. a Feign client interface). */
  owner?: Ref
}

export const refKey = (ref: Ref): string => `${ref.file.path}#${ref.symbol.id}`
const MAX_DEPTH = 10
const CONNECTS = /(^|_)(get|create|make|open|connect|connection|conn|client|db|session|pool|redis|cache|producer|channel)|^(get|create|open|make|connect)[A-Z]/

export class Resolver {
  readonly files: readonly FileFacts[]
  private readonly classes = new Map<string, Ref[]>()
  private readonly members = new Map<string, SymbolFact[]>()
  private readonly symbols = new Map<string, Ref>()
  private readonly modules = new Map<string, FileFacts[]>()
  private readonly subclasses = new Map<string, Ref[]>()
  private readonly libraries: Library[]
  private readonly nameCache = new Map<string, Origin | null>()
  private readonly libraryCache = new Map<string, Library | null>()

  constructor(files: readonly FileFacts[]) {
    this.files = files
    const add = <T>(map: Map<string, T[]>, key: string, value: T) => {
      const list = map.get(key)
      if (list) list.push(value)
      else map.set(key, [value])
    }
    const used = new Set<Library>()
    for (const file of files) {
      for (const symbol of file.symbols) {
        const ref = { file, symbol }
        this.symbols.set(refKey(ref), ref)
        if (symbol.kind === 'class') {
          add(this.classes, symbol.name, ref)
          for (const base of symbol.bases ?? []) add(this.subclasses, base, ref)
        } else if (symbol.kind === 'function' && symbol.parent) add(this.members, `${file.path}#${symbol.parent}`, symbol)
      }
      if (file.language === 'python') {
        const parts = file.path.replace(/\.py$/, '').split('/')
        if (parts[parts.length - 1] === '__init__') parts.pop()
        for (let i = parts.length - 1; i >= 0; i--) add(this.modules, parts.slice(i).join('.'), file)
      }
      for (const i of file.imports) {
        const library = libraryOfModule(i.module)
        if (library) used.add(library)
      }
    }
    this.libraries = LIBRARIES.filter((l) => used.has(l) && l.types)
  }

  symbol(file: FileFacts, id: string | undefined): Ref | undefined {
    return id ? this.symbols.get(`${file.path}#${id}`) : undefined
  }

  /** Nearest enclosing class. */
  classOf(file: FileFacts, id: string | undefined): Ref | undefined {
    for (let ref = this.symbol(file, id); ref; ref = this.symbol(file, ref.symbol.parent)) if (ref.symbol.kind === 'class') return ref
    return undefined
  }

  /** Python module → file, preferring the one closest to the importing file. */
  private moduleFile(from: FileFacts, module: string): FileFacts | undefined {
    let name = module
    if (module.startsWith('.')) {
      const dots = /^\.+/.exec(module)![0].length
      const parts = from.path.split('/').slice(0, -1)
      name = [...parts.slice(0, parts.length - dots + 1), ...module.slice(dots).split('.')].filter(Boolean).join('.')
    }
    const found = this.modules.get(name) ?? []
    const shared = (f: FileFacts) => {
      let n = 0
      while (n < f.path.length && f.path[n] === from.path[n]) n++
      return n
    }
    return [...found].sort((a, b) => shared(b) - shared(a))[0]
  }

  private topLevel(file: FileFacts, name: string, depth: number): Origin | undefined {
    const symbol = file.symbols.find((s) => !s.parent && s.name === name && s.kind !== 'closure')
    if (symbol) return { kind: symbol.kind === 'class' ? 'class' : 'function', ref: { file, symbol } }
    return this.resolveName(file, undefined, name, depth + 1)
  }

  private imported(file: FileFacts, name: string, depth: number): Origin | undefined {
    for (const imp of file.imports) {
      if (!imp.names.includes(name)) continue
      const original = imp.renamed?.[name] ?? name
      // `from google.cloud import pubsub_v1`: the name completes the path.
      const library = libraryOfModule(`${imp.module}.${original}`) ?? libraryOfModule(imp.module)
      if (library) return { kind: 'library', library }
      if (file.language === 'java') return this.classNamed(file, original)
      const whole = this.moduleFile(file, imp.module)
      const isPlainImport = imp.module === name || imp.module.split('.')[0] === name
      if (whole && !isPlainImport) {
        const inside = this.topLevel(whole, original, depth)
        if (inside) return inside
      }
      const submodule = this.moduleFile(file, imp.module.endsWith('.') ? `${imp.module}${original}` : `${imp.module}.${original}`)
      if (submodule) return { kind: 'module', file: submodule }
      if (whole) return { kind: 'module', file: whole }
    }
    return undefined
  }

  /** Where a variable is defined: `users.router` → the file of `users`, `router`. */
  locate(file: FileFacts, path: string): { file: FileFacts; name: string } | undefined {
    const parts = path.replace(/\(\)/g, '').split('.')
    if (parts.length === 1) {
      const name = parts[0]!
      if (file.bindings.some((b) => b.name === name)) return { file, name }
      for (const imp of file.imports) {
        if (!imp.names.includes(name)) continue
        const target = this.moduleFile(file, imp.module)
        const original = imp.renamed?.[name] ?? name
        if (!target) continue
        // Follow re-exports: `from .api import router` in a package's __init__.
        return target !== file && target.imports.some((i) => i.names.includes(original)) ? this.locate(target, original) : { file: target, name: original }
      }
      return undefined
    }
    const head = this.resolveName(file, undefined, parts[0]!)
    return head?.kind === 'module' ? this.locate(head.file, parts.slice(1).join('.')) ?? { file: head.file, name: parts[1]! } : undefined
  }

  /** Function that FastAPI runs for an aliased parameter type: `CurrentUser = Annotated[User, Depends(f)]`. */
  dependencyOfType(file: FileFacts, type: string): Ref | undefined {
    const at = this.locate(file, type)
    const binding = at?.file.bindings.find((b) => !b.in && b.name === at.name && b.from)
    const origin = binding ? this.resolvePath(at!.file, undefined, binding.from!) : undefined
    return origin?.kind === 'function' ? origin.ref : undefined
  }

  private classNamed(file: FileFacts, name: string): Origin | undefined {
    const found = this.classes.get(name) ?? []
    const ref = found.find((r) => r.file === file) ?? (found.length === 1 ? found[0] : found.find((r) => r.file.path.split('/').slice(0, -1).join('/') === file.path.split('/').slice(0, -1).join('/')))
    return ref ? { kind: 'class', ref } : undefined
  }

  resolveType(file: FileFacts, type: string, depth = 0): Origin | undefined {
    if (depth > MAX_DEPTH) return undefined
    const imported = this.imported(file, type, depth)
    if (imported) return imported
    const local = file.symbols.some((s) => s.name === type && s.kind === 'class') || file.language === 'java' ? this.classNamed(file, type) : undefined
    if (local) return local
    // An alias: `SessionDep = Annotated[Session, Depends(get_db)]`.
    const alias = file.bindings.find((b) => !b.in && b.name === type)
    if (alias) return this.fromBinding(file, alias, depth + 1)
    const library = this.libraries.find((l) => l.types!.test(type))
    return library ? { kind: 'library', library } : undefined
  }

  private fromBinding(file: FileFacts, binding: BindingFact, depth: number): Origin | undefined {
    const typed = binding.type ? this.resolveType(file, binding.type, depth + 1) : undefined
    if (typed) return typed
    if (binding.typeRoot) {
      // `pool: asyncpg.Pool`: only `asyncpg` is imported.
      const root = this.imported(file, binding.typeRoot, depth + 1)
      if (root?.kind === 'library') return root
    }
    if (binding.itemOf) {
      // `client["shop"]["orders"]` is a collection; an item of any other result is just data.
      const owner = this.resolvePath(file, binding.in, binding.itemOf, depth + 1)
      return owner?.kind === 'library' && owner.library.id === 'mongodb' ? owner : undefined
    }
    if (!binding.from) return undefined
    if (/(^|\.)boto3\.(client|resource)$|^session\.(client|resource)$/.test(binding.from)) {
      const call = file.calls.find((c) => c.line === binding.line && c.callee === binding.from)
      const service = BOTO3_SERVICES[call?.strings[0] ?? '']
      if (service) return { kind: 'library', library: libraryById(service) }
    }
    return this.resolvePath(file, binding.in, `${binding.from}()`, depth + 1)
  }

  /** What `name` refers to at a place in a file. */
  resolveName(file: FileFacts, scope: string | undefined, name: string, depth = 0): Origin | undefined {
    if (depth > MAX_DEPTH) return undefined
    const key = `${file.path}#${scope ?? ''}#${name}`
    const cached = this.nameCache.get(key)
    if (cached !== undefined) return cached ?? undefined
    this.nameCache.set(key, null) // breaks cycles such as `x = f(x)`
    const found = this.lookUp(file, scope, name, depth)
    this.nameCache.set(key, found ?? null)
    return found
  }

  private lookUp(file: FileFacts, scope: string | undefined, name: string, depth: number): Origin | undefined {
    for (let id = scope; ; id = this.symbol(file, id)?.symbol.parent) {
      for (const binding of file.bindings) {
        if (binding.in !== id || binding.name !== name) continue
        const found = this.fromBinding(file, binding, depth + 1)
        if (found) return found
      }
      if (id === undefined) break
    }
    const owner = this.classOf(file, scope)
    if (owner) {
      const field = this.member(owner, name, depth + 1)
      if (field) return field
    }
    const imported = this.imported(file, name, depth + 1)
    if (imported) return imported
    const symbol = file.symbols.find((s) => s.name === name && s.kind !== 'closure' && (!s.parent || s.parent === scope))
    if (symbol) return { kind: symbol.kind === 'class' ? 'class' : 'function', ref: { file, symbol } }
    return file.language === 'java' ? this.classNamed(file, name) : undefined
  }

  /** Field, property, or method of a class, including inherited ones. */
  private member(owner: Ref, name: string, depth: number): Origin | undefined {
    if (depth > MAX_DEPTH) return undefined
    const { file, symbol } = owner
    const method = this.members.get(refKey(owner))?.find((m) => m.name === name)
    if (method) {
      const isProperty = file.annotations.some((a) => a.on === method.id && /(^|\.)(cached_)?property$/.test(a.name))
      return isProperty && method.returns ? this.resolveType(file, method.returns, depth + 1) : { kind: 'function', ref: { file, symbol: method } }
    }
    for (const binding of file.bindings) {
      if (binding.name !== name || !binding.in) continue
      if (binding.in !== symbol.id && this.symbol(file, binding.in)?.symbol.parent !== symbol.id) continue
      const found = this.fromBinding(file, binding, depth + 1)
      if (found) return found
    }
    for (const base of symbol.bases ?? []) {
      const parent = this.resolveType(file, base, depth + 1)
      const found = parent?.kind === 'class' && refKey(parent.ref) !== refKey(owner) ? this.member(parent.ref, name, depth + 1) : undefined
      if (found) return found
    }
    return undefined
  }

  /** Library a class builds on: `interface Orders extends JpaRepository`, `class Order(Model)`. */
  libraryOfClass(ref: Ref, depth = 0): Library | undefined {
    const key = refKey(ref)
    const cached = this.libraryCache.get(key)
    if (cached !== undefined) return cached ?? undefined
    this.libraryCache.set(key, null)
    let found: Library | undefined
    if (depth < MAX_DEPTH) {
      if (ref.file.annotations.some((a) => a.on === ref.symbol.id && /^(FeignClient|HttpExchange|RegisterRestClient)$/.test(a.name))) found = libraryById('http-client')
      for (const base of ref.symbol.bases ?? []) {
        if (found) break
        const origin = this.resolveType(ref.file, base)
        if (origin?.kind === 'library' && origin.library.kind !== 'web') found = origin.library
        else if (origin?.kind === 'class' && refKey(origin.ref) !== key) found = this.libraryOfClass(origin.ref, depth + 1)
      }
      // `class Order(models.Model)`: only `models` is imported.
      for (const root of ref.symbol.baseRoots ?? []) {
        if (found) break
        const origin = this.imported(ref.file, root, depth + 1)
        if (origin?.kind === 'library' && origin.library.kind === 'store') found = origin.library
      }
    }
    this.libraryCache.set(key, found ?? null)
    return found
  }

  /** Methods with this name that the program wrote on classes built on a library. */
  methodsOn(library: Library, name: string): Ref[] {
    const found: Ref[] = []
    for (const refs of this.classes.values())
      for (const ref of refs) {
        const method = this.members.get(refKey(ref))?.find((m) => m.name === name)
        if (method && this.libraryOfClass(ref) === library) found.push({ file: ref.file, symbol: method })
      }
    return found
  }

  /** `client.build().get` → what the last part belongs to. A trailing `()` means the call's result. */
  resolvePath(file: FileFacts, scope: string | undefined, path: string, depth = 0): Origin | undefined {
    if (depth > MAX_DEPTH) return undefined
    const parts = path.split('.')
    let current: Origin | undefined
    for (let i = 0; i < parts.length; i++) {
      const called = parts[i]!.endsWith('()')
      const name = parts[i]!.replace(/\(\)$/, '')
      if (i === 0) current = this.resolveName(file, scope, name, depth + 1)
      else if (current?.kind === 'module') current = this.topLevel(current.file, name, depth + 1)
      else if (current?.kind === 'class') {
        const owner = current.ref
        // `Order.objects.filter`, `repo.save`: inherited from the library.
        const member = this.member(owner, name, depth + 1)
        const library: Library | undefined = member ? undefined : this.libraryOfClass(owner)
        current = member ?? (library ? { kind: 'library', library } : undefined)
      } else if (current?.kind === 'function') current = undefined
      if (!current) return undefined
      if (current.kind === 'library') return current
      if (called && current.kind === 'function') current = this.result(current.ref, depth + 1)
    }
    return current
  }

  /** What a function returns: its declared type, or the connection it plainly creates. */
  private result(ref: Ref, depth: number): Origin | undefined {
    const typed = ref.symbol.returns ? this.resolveType(ref.file, ref.symbol.returns, depth) : undefined
    if (typed || !CONNECTS.test(ref.symbol.name) || depth > MAX_DEPTH) return typed
    const libraries = new Set<Library>()
    for (const call of ref.file.calls) {
      if (call.in !== ref.symbol.id) continue
      const origin = this.resolvePath(ref.file, call.in, call.callee, depth + 1)
      if (origin?.kind === 'library' && origin.library.kind !== 'web') libraries.add(origin.library)
    }
    return libraries.size === 1 ? { kind: 'library', library: [...libraries][0]! } : undefined
  }

  private methods(owner: Ref, name: string, depth = 0): Ref[] {
    const own = this.members.get(refKey(owner))?.filter((m) => m.name === name).map((symbol) => ({ file: owner.file, symbol })) ?? []
    // An interface or abstract method: the implementations are what runs.
    const implementations = depth < 3 ? (this.subclasses.get(owner.symbol.name) ?? []).filter((r) => refKey(r) !== refKey(owner)).flatMap((r) => this.members.get(refKey(r))?.filter((m) => m.name === name).map((symbol) => ({ file: r.file, symbol })) ?? []) : []
    if (own.length + implementations.length > 0) return [...own, ...implementations]
    for (const base of owner.symbol.bases ?? []) {
      const parent = depth < 5 ? this.resolveType(owner.file, base) : undefined
      const found = parent?.kind === 'class' && refKey(parent.ref) !== refKey(owner) ? this.methods(parent.ref, name, depth + 1) : []
      if (found.length) return found
    }
    return []
  }

  resolveCall(file: FileFacts, call: CallFact): Resolution {
    const parts = call.callee.split('.')
    const name = parts[parts.length - 1]!
    if (parts.length === 1) {
      const origin = this.resolveName(file, call.in, name)
      if (origin?.kind === 'library') return { targets: [], library: origin.library }
      if (origin?.kind === 'function') return { targets: [origin.ref] }
      if (origin?.kind === 'class') return { targets: [...this.methods(origin.ref, '__init__'), ...this.methods(origin.ref, origin.ref.symbol.name)], owner: origin.ref }
      return { targets: [] }
    }
    const receiver = this.resolvePath(file, call.in, parts.slice(0, -1).join('.'))
    if (receiver?.kind === 'library') return { targets: [], library: receiver.library }
    if (receiver?.kind === 'module') {
      const origin = this.topLevel(receiver.file, name, 0)
      if (origin?.kind === 'function') return { targets: [origin.ref] }
      if (origin?.kind === 'library') return { targets: [], library: origin.library }
      if (origin?.kind === 'class') return { targets: this.methods(origin.ref, '__init__'), owner: origin.ref }
      return { targets: [] }
    }
    if (receiver?.kind === 'class') {
      const library = this.libraryOfClass(receiver.ref)
      const targets = this.methods(receiver.ref, name).filter((t) => refKey(t) !== `${file.path}#${call.in}` || !receiver.ref.symbol.bases)
      // `JpaRepository` methods have no body here: the call itself is the database access.
      const hasBody = targets.some((t) => t.file.calls.some((c) => c.in === t.symbol.id))
      return { targets, owner: receiver.ref, ...(library && !hasBody ? { library } : {}) }
    }
    return { targets: [] }
  }

  /** Library behind a value passed as an argument: `queries.all(self.connection)`. */
  libraryOfReference(file: FileFacts, scope: string | undefined, path: string): Library | undefined {
    const origin = this.resolvePath(file, scope, path)
    return origin?.kind === 'library' ? origin.library : undefined
  }
}
