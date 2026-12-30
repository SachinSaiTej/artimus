/**
 * Reads Python and Java source into facts. Files are parsed, never executed, and
 * no AI is involved: the same code always gives the same facts. One tree walk
 * serves both languages; the table below names each idea in either grammar.
 */
import { createRequire } from 'node:module'
import path from 'node:path'
import { Language as Grammar, Parser, type Node } from 'web-tree-sitter'
import { isSettingName, normalizeCallee, simpleType, typeText, urlsIn, type FileFacts, type SymbolFact } from './facts'
import type { Language } from './languages'
import { readCallCode, readNamedStatement, readPurpose, readStatement, type QueryFact } from './queries'
import { readTimers } from './timers'

type Kind = 'call' | 'import' | 'function' | 'closure' | 'class' | 'annotation' | 'binding' | 'string'

const NODE_KINDS: Record<string, Kind> = {
  // Python
  call: 'call', import_statement: 'import', import_from_statement: 'import', function_definition: 'function', lambda: 'closure',
  class_definition: 'class', decorator: 'annotation', assignment: 'binding', typed_parameter: 'binding', typed_default_parameter: 'binding',
  default_parameter: 'binding', as_pattern: 'binding', named_expression: 'binding', string: 'string',
  // Java
  method_invocation: 'call', object_creation_expression: 'call', import_declaration: 'import', method_declaration: 'function',
  constructor_declaration: 'function', compact_constructor_declaration: 'function', lambda_expression: 'closure', class_declaration: 'class', interface_declaration: 'class',
  record_declaration: 'class', enum_declaration: 'class', annotation: 'annotation', marker_annotation: 'annotation', variable_declarator: 'binding',
  formal_parameter: 'binding', resource: 'binding', assignment_expression: 'binding', string_literal: 'string',
}

const REFERENCE = new Set(['identifier', 'attribute', 'field_access', 'method_reference'])
const HERITAGE = new Set(['superclass', 'super_interfaces', 'extends_interfaces'])

const require = createRequire(import.meta.url)
let grammars: Promise<Record<Language, Grammar>> | undefined

export function loadGrammars(): Promise<Record<Language, Grammar>> {
  grammars ??= (async () => {
    await Parser.init()
    const dir = path.join(path.dirname(require.resolve('@vscode/tree-sitter-wasm/package.json')), 'wasm')
    const [python, java] = await Promise.all(['python', 'java'].map((name) => Grammar.load(path.join(dir, `tree-sitter-${name}.wasm`))))
    return { python: python!, java: java! }
  })()
  return grammars
}

const children = (node: Node): Node[] => node.namedChildren.filter((c): c is Node => c !== null)
const lineOf = (node: Node): number => node.startPosition.row + 1

/** Text of a string literal with interpolated parts as `{}`. */
function literal(node: Node): string {
  return children(node)
    .map((c) => (c.type === 'interpolation' ? '{}' : /content|fragment|escape_sequence/.test(c.type) ? c.text : ''))
    .join('')
    .slice(0, 2000)
}

interface Call {
  callee: string
  args: Node | null
}

function readCall(node: Node): Call | undefined {
  const args = node.childForFieldName('arguments')
  const raw = args ? node.text.slice(0, args.startIndex - node.startIndex) : node.text
  const callee = normalizeCallee(raw)
  return callee ? { callee, args } : undefined
}

interface Arguments {
  strings: string[]
  references: string[]
  closures: Node[]
  ports: number[]
}

function stringsUnder(node: Node): string[] {
  return children(node).flatMap((c) => (NODE_KINDS[c.type] === 'string' ? [literal(c)] : c.type === 'interpolation' ? [] : stringsUnder(c)))
}

function readArguments(args: Node | null): Arguments {
  const found: Arguments = { strings: [], references: [], closures: [], ports: [] }
  const visitAll = (node: Node, depth: number): void => {
    for (const child of children(node)) visit(child, depth)
  }
  const visit = (node: Node, depth: number): void => {
    const kind = NODE_KINDS[node.type]
    if (kind === 'string') {
      found.strings.push(literal(node))
      // Names used inside `f"{base_url}/pay"`.
      for (const part of children(node)) if (part.type === 'interpolation') visitAll(part, 4)
    } else if (kind === 'closure') found.closures.push(node)
    else if (kind === 'call') {
      // The nested call is reported on its own; here only its path matters.
      const inner = readCall(node)
      if (inner) found.references.push(inner.callee)
      // `"http://host/{}".format(id)` and `String.format("http://host/%s", id)` are still that string.
      if (inner && /(^|\.)format(ted)?$/.test(inner.callee)) for (const text of stringsUnder(node)) found.strings.push(text)
    } else if (REFERENCE.has(node.type)) found.references.push(normalizeCallee(node.text))
    else if (node.type === 'integer' || node.type === 'decimal_integer_literal') {
      const value = Number(node.text)
      if (value >= 80 && value <= 65535) found.ports.push(value)
    } else if (node.type === 'keyword_argument' || node.type === 'element_value_pair') {
      const value = node.childForFieldName('value')
      if (value) visit(value, depth)
    } else if (depth < 5) visitAll(node, depth + 1)
  }
  if (args) visitAll(args, 0)
  return found
}

const SUBJECT_ARGUMENT = /^(topics?|queues?|channels?|destination|value)$/
/** `@KafkaListener`, `@Incoming`, `@broker.subscriber`, `@app.agent`. */
const LISTENER = /(Listener|^Incoming|\.subscriber|\.agent)$/
const CONSUMER = /^(KafkaConsumer|AIOKafkaConsumer|basic_consume|subscribe)$/

/** Topic names given to a listener: plain strings, alone or in a list. Group ids and other settings are not topics. */
function readSubjects(args: Node | null): string[] {
  const strings = (node: Node): string[] => (NODE_KINDS[node.type] === 'string' ? [literal(node)] : /^(list|tuple|set|element_value_array_initializer|array_initializer)$/.test(node.type) || /\b(List|Set|Arrays)\.(of|asList)\(/.test(node.text) ? stringsUnder(node) : [])
  const found = (args ? children(args) : []).flatMap((child) => {
    if (child.type !== 'keyword_argument' && child.type !== 'element_value_pair') return strings(child)
    const name = child.childForFieldName('name') ?? child.childForFieldName('key')
    const value = child.childForFieldName('value')
    return name && value && SUBJECT_ARGUMENT.test(name.text) ? strings(value) : []
  })
  return [...new Set(found.filter((s) => s && !/[:\s]/.test(s.replace(/^[$#]\{.*\}$/, 'setting'))))]
}

interface Binding {
  names: string[]
  from?: string
  type?: string
  path?: string
  configKey?: string
  query?: QueryFact
}

/** `x = f()`, `X x = new X()`, `def h(x: X = Depends(f))`, `with f() as x`. */
function readBinding(node: Node): Binding | undefined {
  let nameNode = node.childForFieldName('left') ?? node.childForFieldName('name')
  let value = node.childForFieldName('right') ?? node.childForFieldName('value')
  if (node.type === 'typed_parameter') nameNode = node.namedChild(0)
  if (node.type === 'as_pattern') {
    value = node.namedChild(0)
    nameNode = node.childForFieldName('alias')
  }
  if (!nameNode) return undefined
  const names = nameNode.text.split(',').map((n) => normalizeCallee(n).split('.').pop()!).filter((n) => /^[A-Za-z_]\w*$/.test(n) && n !== '_')
  if (names.length === 0 || names.length > 6) return undefined

  // Java declares the type on the enclosing declaration: `Repo a = …, b;`
  const typeNode = node.childForFieldName('type') ?? (node.type === 'variable_declarator' ? node.parent?.childForFieldName('type') : null)
  let typeText = typeNode?.text
  let from: string | undefined
  while (value && (value.type === 'await' || value.type === 'parenthesized_expression' || value.type === 'cast_expression')) {
    value = value.childForFieldName('value') ?? value.namedChild(0)
  }
  if (value && NODE_KINDS[value.type] === 'call') {
    const call = readCall(value)
    from = call?.callee
    // FastAPI injects what the dependency returns.
    if (call && /(^|\.)(Depends|Security)$/.test(call.callee)) from = readArguments(call.args).references[0]
  } else if (value?.text.startsWith('Annotated[')) typeText = value.text
  // `Annotated[Session, Depends(get_db)]`
  from ??= /\b(?:Depends|Security)\(\s*([\w.]+)/.exec(typeText ?? '')?.[1]
  let type = typeText ? simpleType(typeText) : undefined
  const typeRoot = /^["']?(?:Optional\[)?([a-z_]\w*)\.[A-Z]/.exec(typeText ?? '')?.[1]
  let item = value
  while (item?.type === 'subscript' && children(item)[1]?.type === 'string') item = item.childForFieldName('value')
  const made = item && NODE_KINDS[item.type] === 'call' ? readCall(item) : undefined
  const itemOf = !item || item === value ? undefined : made ? `${made.callee}()` : REFERENCE.has(item.type) ? normalizeCallee(item.text) : undefined
  if (type === 'var') type = undefined
  const constant = value && NODE_KINDS[value.type] === 'string' ? literal(value) : ''
  const path = /^\/[\w\-./{}<>:]*$/.test(constant) ? constant : undefined
  // Java: `@Value("${payments.url}") String url` on a field or a parameter.
  const annotated = node.type === 'variable_declarator' ? node.parent : node.type === 'formal_parameter' ? node : null
  const configKey = annotated ? /@Value\(\s*(?:value\s*=\s*)?"[^"]*?\$\{([\w.-]+)/.exec(annotated.text)?.[1] : undefined
  const query = readNamedStatement(value)
  return { names, ...(from ? { from } : {}), ...(query ? { query } : {}), ...(type ? { type } : {}), ...(typeRoot ? { typeRoot } : {}), ...(itemOf ? { itemOf } : {}), ...(path ? { path } : {}), ...(configKey ? { configKey } : {}) }
}

const ACCESSOR = /^(get|set|is)(?=[A-Z_])/
const CLASS_FORM: Record<string, SymbolFact['form']> = { interface_declaration: 'interface', enum_declaration: 'enum', record_declaration: 'record' }

/** Parameters without default values: those can be secrets. */
function readParameters(node: Node, method: boolean): NonNullable<SymbolFact['params']> {
  const list = node.childForFieldName('parameters')
  const found = (list ? children(list) : []).flatMap((p): NonNullable<SymbolFact['params']> => {
    if (/comment|separator|receiver_parameter/.test(p.type)) return []
    // `String... names`, `**options: Any`: the name sits one level down.
    const declarator = children(p).find((c) => c.type === 'variable_declarator')
    const nameNode = /^identifier$|_splat_pattern$/.test(p.type) ? p : (p.childForFieldName('name') ?? declarator?.childForFieldName('name') ?? p.namedChild(0))
    const name = /^\*{0,2}[A-Za-z_$][\w$]*$/.exec(nameNode?.text ?? '')?.[0]
    if (!name) return []
    const typeNode = p.childForFieldName('type') ?? (p.type === 'spread_parameter' ? children(p).find((c) => /type|identifier/.test(c.type)) : null)
    const type = typeNode ? typeText(typeNode.text) : undefined
    return [{ name: p.type === 'spread_parameter' ? `...${name}` : name, ...(type ? { type } : {}) }]
  })
  return method && /^(self|cls)$/.test(found[0]?.name ?? '') ? found.slice(1) : found
}

const callsSomething = (node: Node): boolean => NODE_KINDS[node.type] === 'call' || children(node).some(callsSomething)

function readShape(node: Node, name: string, language: Language, method: boolean): Partial<SymbolFact> {
  const body = node.childForFieldName('body')
  const params = readParameters(node, method)
  const returned = node.childForFieldName('return_type') ?? (language === 'java' ? node.childForFieldName('type') : null)
  const returnType = returned ? typeText(returned.text) : undefined
  const accessor = method && body !== null && ACCESSOR.test(name) && children(body).filter((c) => !/comment/.test(c.type)).length <= 1 && !callsSomething(body)
  return { ...(params.length ? { params } : {}), ...(returnType && !/^(void|None)$/.test(returnType) ? { returnType } : {}), ...(accessor ? { accessor } : {}), ...(language === 'java' && !body ? { abstract: true } : {}) }
}

function readImports(node: Node, language: Language): Omit<FileFacts['imports'][number], 'line'>[] {
  if (language === 'java') {
    // `import static a.b.C.method;` binds `method`; `import a.b.*;` binds nothing visible.
    const module = node.text.replace(/^import\s+(static\s+)?/, '').replace(/[\s;]+$/g, '')
    return [{ module, names: module.endsWith('*') ? [] : [module.split('.').pop()!] }]
  }
  const named = node.childrenForFieldName('name').filter((n): n is Node => n !== null)
  const local = (n: Node): string => (n.childForFieldName('alias') ?? n).text
  const module = node.childForFieldName('module_name')
  if (module) {
    const aliased = named.filter((n) => n.childForFieldName('alias'))
    const renamed = Object.fromEntries(aliased.map((n) => [local(n), n.childForFieldName('name')!.text]))
    return [{ module: module.text, names: named.map(local), ...(aliased.length ? { renamed } : {}) }]
  }
  return named.map((n) => {
    const target = (n.childForFieldName('name') ?? n).text
    return { module: target, names: [n.childForFieldName('alias')?.text ?? target.split('.')[0]!] }
  })
}

interface Scope {
  symbol?: SymbolFact
  /** Variable being assigned, while inside its value. */
  target?: string
  /** Annotations before this offset belong to `symbol`; later ones to the next declaration. */
  bodyStart: number
}

export async function readSource(file: { path: string; text: string }, language: Language): Promise<FileFacts> {
  const grammar = (await loadGrammars())[language]
  const parser = new Parser()
  parser.setLanguage(grammar)
  const tree = parser.parse(file.text)
  const facts: FileFacts = {
    path: file.path, language, partial: false, imports: [], symbols: [], calls: [], annotations: [], bindings: [], settings: [], urls: [], timers: [],
  }
  if (!tree) {
    parser.delete()
    return { ...facts, partial: true }
  }
  facts.partial = tree.rootNode.hasError

  /** Python decorators come before the declaration they annotate. */
  let waiting: number[] = []
  const symbolIds = new Map<number, string>()
  const usedIds = new Set<string>()

  const declare = (node: Node, kind: SymbolFact['kind'], name: string, parent?: SymbolFact): SymbolFact => {
    const base = `${parent?.kind === 'class' ? `${parent.name}.` : ''}${name}@${lineOf(node)}`
    let id = base
    for (let n = 2; usedIds.has(id); n++) id = `${base}~${n}`
    usedIds.add(id)
    const symbol: SymbolFact = { id, name, kind, line: lineOf(node), endLine: node.endPosition.row + 1, ...(parent ? { parent: parent.id } : {}) }
    facts.symbols.push(symbol)
    symbolIds.set(node.id, id)
    if (kind !== 'closure') {
      for (const index of waiting) facts.annotations[index]!.on = id
      waiting = []
    }
    return symbol
  }

  const visit = (node: Node, scope: Scope): void => {
    const kind = NODE_KINDS[node.type]
    const line = lineOf(node)
    const inside = scope.symbol ? { in: scope.symbol.id } : {}
    let next = scope
    let call: Call | undefined

    if (kind === 'import') {
      for (const found of readImports(node, language)) facts.imports.push({ ...found, line })
      return
    }
    if (kind === 'class' || kind === 'function') {
      const name = node.childForFieldName('name')?.text
      if (name) {
        const symbol = declare(node, kind, name, scope.symbol)
        const nameLine = lineOf(node.childForFieldName('name')!)
        if (nameLine !== symbol.line) symbol.nameLine = nameLine
        const heritage = language === 'python' ? [node.childForFieldName('superclasses')] : children(node).filter((c) => HERITAGE.has(c.type))
        const written = heritage.flatMap((h) => (h ? h.text.replace(/<[^<>]*(?:<[^<>]*>[^<>]*)*>/g, '').replace(/\[[^[\]]*(?:\[[^[\]]*\][^[\]]*)*\]/g, '').replace(/\b(extends|implements)\b|[()]/g, ' ').split(',') : []))
          .filter((b) => !b.includes('=')).map((b) => b.trim())
        const bases = written.map((b) => simpleType(b)).filter((b): b is string => Boolean(b))
        if (kind === 'class' && bases.length > 0) symbol.bases = bases
        const roots = language === 'python' ? written.flatMap((b) => /^([a-z_]\w*)\./.exec(b)?.[1] ?? []) : []
        if (kind === 'class' && roots.length > 0) symbol.baseRoots = roots
        const returned = kind === 'function' ? (node.childForFieldName('return_type') ?? (language === 'java' ? node.childForFieldName('type') : null)) : null
        const returns = returned ? simpleType(returned.text) : undefined
        if (returns && returns !== 'void' && returns !== 'None') symbol.returns = returns
        if (kind === 'function') Object.assign(symbol, readShape(node, name, language, scope.symbol?.kind === 'class'))
        else if (CLASS_FORM[node.type]) symbol.form = CLASS_FORM[node.type]!
        const purpose = kind === 'function' ? readPurpose(node) : undefined
        if (purpose) symbol.purpose = purpose
        next = { symbol, bodyStart: node.childForFieldName('body')?.startIndex ?? node.endIndex }
      }
    } else if (kind === 'closure') {
      const symbol = declare(node, 'closure', 'inline', scope.symbol)
      next = { symbol, bodyStart: node.startIndex }
    } else if (kind === 'annotation') {
      const target = language === 'python' ? node.namedChild(0) : node
      if (target) {
        const args = target.childForFieldName('arguments')
        const { strings, references } = readArguments(args)
        const sql = language === 'java' ? readStatement(args).query : undefined
        const raw = args ? target.text.slice(0, args.startIndex - target.startIndex) : target.text
        const annotates = language === 'java' && scope.symbol && node.startIndex < scope.bodyStart ? { on: scope.symbol.id } : {}
        const name = normalizeCallee(raw.replace(/^@/, ''))
        const subjects = LISTENER.test(name) ? readSubjects(args) : []
        facts.annotations.push({ name, strings, references, ...(subjects.length ? { subjects } : {}), ...(sql ? { sql } : {}), line, ...annotates })
        if (language === 'python') waiting.push(facts.annotations.length - 1)
      }
    } else if (kind === 'binding') {
      const { names, ...origin } = readBinding(node) ?? { names: [] }
      if (Object.keys(origin).length > 0) for (const name of names) facts.bindings.push({ name, ...origin, line, ...inside })
      if (names.length === 1) next = { ...scope, target: names[0]! }
    } else if (kind === 'string') {
      const value = literal(node)
      const bound = scope.target ? { boundTo: scope.target } : {}
      for (const url of urlsIn(value)) facts.urls.push({ ...url, ...bound, line, ...inside })
      if (isSettingName(value)) facts.settings.push({ name: value, ...bound, line, ...inside })
    } else if (kind === 'call') call = readCall(node)

    for (const child of children(node)) visit(child, next)

    if (call) {
      const { strings, references, closures, ports } = readArguments(call.args)
      const ids = closures.map((c) => symbolIds.get(c.id)).filter((id): id is string => id !== undefined)
      const statement = readStatement(call.args)
      const code = readCallCode(node)
      const subjects = CONSUMER.test(call.callee.slice(call.callee.lastIndexOf('.') + 1)) ? readSubjects(call.args) : []
      facts.calls.push({
        callee: call.callee, strings, references, closures: ids, ports, line, ...inside, ...(call.args ? { args: children(call.args).filter((c) => !/comment/.test(c.type)).length } : {}),
        ...(subjects.length ? { subjects } : {}), ...(statement.query ? { sql: statement.query } : {}), ...(statement.names.length ? { statementNames: statement.names } : {}), ...(code ? { code } : {}),
      })
    }
  }

  try {
    visit(tree.rootNode, { bodyStart: 0 })
    facts.timers = readTimers(tree.rootNode, language, symbolIds)
  } finally {
    tree.delete()
    parser.delete()
  }
  return facts
}
