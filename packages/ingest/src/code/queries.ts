/**
 * The query behind a database call, as far as the source shows it: SQL text, or
 * the call itself when a library builds the query.
 *
 * Queries are written into the diagram, and literals in them can be secrets or
 * personal data. So text values and long numbers are masked and comments dropped,
 * here, before anything else sees the query.
 */
import type { Node } from 'web-tree-sitter'

export interface QueryFact {
  /** `sql`: a statement. `code`: the call that builds it, `session.query(Report).delete()`. */
  kind: 'sql' | 'code'
  text: string
}

const MAX_QUERY = 600
const MAX_CODE = 240
/** Reading a call this long would cost more than it tells. */
const MAX_CODE_SOURCE = 6_000

const SQL_START = /^(?:select\s|insert\s+(?:ignore\s+|overwrite\s+)?into\s|update\s+[\w."`[\]{}:]+\s+(?:as\s+)?(?:\w+\s+)?set\s|delete\s+(?:\w+\s+)?from\s|merge\s+into\s|replace\s+into\s|with\s+(?:recursive\s+)?\w+\s*(?:\([^)]*\)\s*)?as\s|truncate\s|(?:create|alter|drop|refresh)\s+(?:table|index|view|materialized|unique|temp|temporary|or)\s|vacuum\b|analyze\s|call\s+\w+|exec\s+\w+|copy\s+\w+|from\s+\w+\s+\w+\s+(?:where|join)\s)/i
const STRINGS = new Set(['string', 'string_literal'])
const COMMENTS = new Set(['comment', 'line_comment', 'block_comment'])
const CALLS = new Set(['call', 'method_invocation', 'object_creation_expression'])

const children = (node: Node): Node[] => node.namedChildren.filter((c): c is Node => c !== null)
const cut = (text: string, limit: number): string => (text.length > limit ? `${text.slice(0, limit - 1).trimEnd()}…` : text)
const maskNumbers = (text: string): string => text.replace(/(?<![\w.])\d{5,}(?:\.\d+)?/g, '?')

/** A SQL statement with its values masked, or undefined when the text is not SQL. */
export function readSql(text: string): QueryFact | undefined {
  const masked = maskSql(text)
  return SQL_START.test(masked) ? { kind: 'sql', text: cut(masked, MAX_QUERY) } : undefined
}

function maskSql(source: string): string {
  // Escapes of the programming language, so that the quotes left are SQL's own.
  const text = source.replace(/\\([\\'"])/g, '$1')
  let out = ''
  let i = 0
  while (i < text.length) {
    const rest = text.slice(i, i + 80)
    const tag = /^\$(?:[A-Za-z_]\w*)?\$/.exec(rest)?.[0]
    if (rest.startsWith('--')) {
      const end = text.indexOf('\n', i)
      i = end < 0 ? text.length : end
    } else if (rest.startsWith('/*')) {
      const end = text.indexOf('*/', i + 2)
      i = end < 0 ? text.length : end + 2
      out += ' '
    } else if (tag) {
      const end = text.indexOf(tag, i + tag.length)
      i = end < 0 ? text.length : end + tag.length
      out += "'?'"
    } else if (text[i] === "'" || text[i] === '"') {
      const quote = text[i]!
      const from = ++i
      while (i < text.length && text[i] !== '\\' && (text[i] !== quote || text[i + 1] === quote)) i += text[i] === quote ? 2 : 1
      if (text[i] === '\\') {
        // Databases disagree on what `\\'` means. A wrong guess would show a value, so stop here.
        out += "'?' …"
        break
      }
      const value = text.slice(from, i++)
      const before = out.trimEnd()
      // `interval '90 days'` says what the query does; `from "Order"` is a table.
      const harmless = quote === "'" ? /\binterval$/i.test(before) && /^\d+ [a-z]+$/i.test(value) : /(\b(from|join|into|update|table)|\.)$/i.test(before) && /^\w+$/.test(value)
      out += harmless ? quote + value + quote : "'?'"
    } else out += text[i++]
  }
  return maskNumbers(out.replace(/\\[nrt]/g, ' ').replace(/\s+/g, ' ').trim().replace(/\s*;$/, ''))
}

/** A MongoDB filter written as text, `{ 'status': ?0 }`: field names stay, values are masked. */
function readDocumentFilter(text: string): QueryFact | undefined {
  if (!/^\s*\{.*:.*\}\s*$/s.test(text) || text.includes('\\')) return undefined
  const masked = text.replace(/(["'])((?:(?!\1).)*)\1(\s*:)?/gs, (_all, quote: string, value: string, colon?: string) => (colon && /^[$\w.]+$/.test(value) ? `${quote}${value}${quote}:` : `"…"${colon ?? ''}`))
  return { kind: 'code', text: cut(maskNumbers(masked.replace(/\s+/g, ' ').trim()), MAX_QUERY) }
}

/** Text of a string literal with interpolated parts as `{}`. */
function textOf(node: Node): string {
  return children(node).map((c) => (c.type === 'interpolation' ? '{}' : /content|fragment|escape_sequence/.test(c.type) ? c.text : '')).join('')
}

/** A string however it is put together: `"a" "b"`, `"a" + x`, `"a %s" % x`, `text("a")`, `"a".format(x)`. */
function stringValue(node: Node | null, depth = 0): string | undefined {
  if (!node || depth > 8) return undefined
  if (STRINGS.has(node.type)) return textOf(node)
  if (node.type === 'concatenated_string') return children(node).map((c) => stringValue(c, depth + 1) ?? '').join('')
  if (node.type === 'parenthesized_expression') return stringValue(node.namedChild(0), depth + 1)
  if (node.type === 'binary_operator' || node.type === 'binary_expression') {
    const left = stringValue(node.childForFieldName('left'), depth + 1)
    const operator = node.childForFieldName('operator')?.text
    if (operator === '%') return left
    if (operator !== '+') return undefined
    const right = stringValue(node.childForFieldName('right'), depth + 1)
    return left === undefined && right === undefined ? undefined : `${left ?? '{}'}${right ?? '{}'}`
  }
  if (CALLS.has(node.type)) {
    const target = node.childForFieldName('function') ?? node.childForFieldName('object')
    const receiver = target?.childForFieldName('object') ?? target
    return stringValue(receiver && STRINGS.has(receiver.type) ? receiver : (node.childForFieldName('arguments')?.namedChild(0) ?? null), depth + 1)
  }
  return undefined
}

export interface Statement {
  query?: QueryFact
  /** Names that may hold the statement: `execute(QUERY)`, `execute(text(QUERY))`. */
  names: string[]
}

/** The statement among a call's or annotation's arguments. */
export function readStatement(args: Node | null): Statement {
  const names: string[] = []
  if (!args) return { names }
  const visit = (node: Node, depth: number): QueryFact | undefined => {
    const value = stringValue(node)
    if (value !== undefined) return readSql(value) ?? (args.type === 'annotation_argument_list' ? readDocumentFilter(value) : undefined)
    if (node.type === 'identifier' || node.type === 'attribute' || node.type === 'field_access') {
      names.push(node.text.replace(/\s/g, '').split('.').pop()!)
      return undefined
    }
    if (depth > 3) return undefined
    const inner = node.type === 'keyword_argument' || node.type === 'element_value_pair' ? node.childForFieldName('value') : CALLS.has(node.type) ? node.childForFieldName('arguments') : null
    for (const child of inner ? [inner] : node.type === 'argument_list' || node.type === 'annotation_argument_list' || node.type === 'element_value_array_initializer' ? children(node) : []) {
      const found = visit(child, depth + 1)
      if (found) return found
    }
    return undefined
  }
  for (const child of children(args)) {
    const query = visit(child, 0)
    if (query) return { query, names }
  }
  return { names: names.slice(0, 4) }
}

/** A statement given a name: `QUERY = "select …"`, `stmt = select(Report).where(…)`. */
export function readNamedStatement(value: Node | null | undefined): QueryFact | undefined {
  if (!value) return undefined
  const text = stringValue(value)
  const sql = text === undefined ? undefined : readSql(text)
  if (sql) return sql
  if (!CALLS.has(value.type) || !/^(?:\w+\.)*(?:select|insert|update|delete|query|createQuery)\(/.test(value.text.slice(0, 200).replace(/\s/g, ''))) return undefined
  return readCode(value)
}

/** The whole expression a call is part of, `session.query(Report).filter(…).delete()`, with values masked. */
export function readCallCode(call: Node): QueryFact | undefined {
  let top = call
  for (let parent = top.parent; parent; parent = top.parent) {
    const isReceiver = parent.childForFieldName('object')?.id === top.id || parent.childForFieldName('function')?.id === top.id
    // What is done with the answer is not part of the query.
    if (!isReceiver || /^(ifPresent|orElse|map$|flatMap$|stream$|forEach$)/.test(parent.childForFieldName('name')?.text ?? '')) break
    top = parent
  }
  return readCode(top)
}

function readCode(node: Node): QueryFact | undefined {
  // In code with syntax errors a value may not be recognised as one.
  if (node.endIndex - node.startIndex > MAX_CODE_SOURCE || node.hasError) return undefined
  const source = node.text
  let out = ''
  let at = 0
  const visit = (n: Node): void => {
    const start = n.startIndex - node.startIndex
    const end = n.endIndex - node.startIndex
    const parent = n.parent
    // Field names of a document query stay: `find({"status": "…"})`.
    const isKey = parent?.type === 'pair' && parent.childForFieldName('key')?.id === n.id && /^["'][$\w.]{1,40}["']$/.test(n.text)
    if (STRINGS.has(n.type) && !isKey) {
      out += `${source.slice(at, start)}"…"`
      at = end
    } else if (COMMENTS.has(n.type)) {
      out += source.slice(at, start)
      at = end
    } else for (const child of children(n)) visit(child)
  }
  visit(node)
  const text = maskNumbers((out + source.slice(at)).replace(/\s+/g, ' ').replace(/([([{]) /g, '$1').replace(/,? ([)\]}.])/g, '$1').replace(/,\)/g, ')').trim())
  return text ? { kind: 'code', text: cut(text, MAX_CODE) } : undefined
}

/** First sentence of a function's own documentation: what its author says it does. */
export function readPurpose(declaration: Node): string | undefined {
  const first = declaration.childForFieldName('body')?.namedChild(0)
  const docstring = first?.type === 'expression_statement' ? first.namedChild(0) : first
  const previous = declaration.previousNamedSibling
  const raw =
    declaration.type === 'function_definition'
      ? docstring?.type === 'string' ? textOf(docstring) : undefined
      : previous?.type === 'block_comment' && previous.text.startsWith('/**') ? previous.text.replace(/^\/\*\*|\*\/$/g, '').replace(/^\s*\*/gm, '') : undefined
  const paragraph = raw?.replace(/<[^>]*>/g, ' ').replace(/\{@\w+\s+([^}]*)\}/g, '$1').trim().split(/\n\s*\n|\n\s*[@:]/)[0]?.replace(/\s+/g, ' ')
  const sentence = paragraph && /^.*?[.!?](?=\s|$)/.exec(paragraph)?.[0]
  const text = (sentence ?? paragraph ?? '')
    .replace(/:\/\/[^@/\s]*@/g, '://')
    // Anything that looks like a key or token rather than a word.
    .replace(/(?=\S*\d)[\w+/=-]{16,}/g, '…')
  return /\b(password|passwd|secret|token|api[_ -]?key)\b\s*[:=]/i.test(text) || !/^[A-Z@\w]/i.test(text) ? undefined : cut(text, 200)
}
