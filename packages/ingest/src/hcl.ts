/**
 * A deliberately small HCL scanner: enough of Terraform's syntax to find
 * top-level blocks, their attributes (with nested-block paths), literal values,
 * and references to other resources. It never evaluates expressions, functions,
 * variables, or modules. Strings, comments, and heredocs are skipped correctly.
 */

export interface HclBlock {
  kind: string
  labels: string[]
  /** 1-based line of the block header. */
  line: number
  attributes: HclAttribute[]
}

export interface HclAttribute {
  /** Dotted path including nested blocks, e.g. `default_action.target_group_arn`. */
  path: string
  /** Raw value text (first line for multi-line values) with comments removed. */
  value: string
  /** Resource addresses referenced anywhere in the value, e.g. `aws_lb.main`. */
  references: string[]
  line: number
}

const REFERENCE = /(?<![\w.])((?:aws|google|azurerm)_[a-z0-9_]+)\.([A-Za-z_][\w-]*)(?=[.\s,)\]}[]|$)/g
const BLOCK_HEADER = /^([A-Za-z_][\w-]*)((?:\s+"(?:[^"\\]|\\.)*"|\s+[A-Za-z_][\w-]*)*)\s*\{\s*$/
const ATTRIBUTE = /^([A-Za-z_][\w-]*)\s*=\s*(.*)$/
/** `resource "aws_s3_bucket" "logs" {}` on one line. */
const EMPTY_BLOCK = /^([A-Za-z_][\w-]*)((?:\s+"(?:[^"\\]|\\.)*"|\s+[A-Za-z_][\w-]*)*)\s*\{\s*\}$/

/** Remove comments and the contents of string literals' escape noise, keeping quotes. */
function stripComments(line: string, state: { inBlockComment: boolean }): string {
  let out = ''
  let inString = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!
    const next = line[i + 1]
    if (state.inBlockComment) {
      if (ch === '*' && next === '/') {
        state.inBlockComment = false
        i++
      }
      continue
    }
    if (inString) {
      out += ch
      if (ch === '\\') {
        out += next ?? ''
        i++
      } else if (ch === '"') inString = false
      continue
    }
    if (ch === '"') {
      inString = true
      out += ch
    } else if (ch === '#' || (ch === '/' && next === '/')) break
    else if (ch === '/' && next === '*') {
      state.inBlockComment = true
      i++
    } else out += ch
  }
  return out
}

/** Net bracket depth change of a value, ignoring brackets inside strings and `${…}`-free text. */
function depthDelta(text: string): number {
  let depth = 0
  let inString = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!
    if (inString) {
      if (ch === '\\') i++
      else if (ch === '"') inString = false
      continue
    }
    if (ch === '"') inString = true
    else if (ch === '{' || ch === '[' || ch === '(') depth++
    else if (ch === '}' || ch === ']' || ch === ')') depth--
  }
  return depth
}

function referencesIn(text: string): string[] {
  const out = new Set<string>()
  for (const m of text.matchAll(REFERENCE)) out.add(`${m[1]}.${m[2]}`)
  return [...out]
}

function labelsOf(raw: string): string[] {
  return [...raw.matchAll(/"((?:[^"\\]|\\.)*)"|([A-Za-z_][\w-]*)/g)].map((m) => m[1] ?? m[2]!)
}

export function parseHcl(text: string): HclBlock[] {
  const lines = text.split(/\r?\n/)
  const blocks: HclBlock[] = []
  const comment = { inBlockComment: false }
  let current: HclBlock | null = null
  const path: string[] = []
  let heredoc: string | null = null
  let attr: HclAttribute | null = null
  let valueDepth = 0

  for (let index = 0; index < lines.length; index++) {
    const raw = lines[index]!
    if (heredoc) {
      if (raw.trim() === heredoc) heredoc = null
      else if (attr) attr.references.push(...referencesIn(raw).filter((r) => !attr!.references.includes(r)))
      continue
    }
    const line = stripComments(raw, comment).trim()
    if (!line) continue
    const heredocStart = /<<-?([A-Z_][A-Z0-9_]*)\s*$/.exec(line)

    if (attr && valueDepth > 0) {
      // Continuation of a multi-line value.
      for (const r of referencesIn(line)) if (!attr.references.includes(r)) attr.references.push(r)
      valueDepth += depthDelta(line)
      if (heredocStart) heredoc = heredocStart[1]!
      continue
    }
    attr = null

    if (!current) {
      const empty = EMPTY_BLOCK.exec(line)
      if (empty) {
        blocks.push({ kind: empty[1]!, labels: labelsOf(empty[2] ?? ''), line: index + 1, attributes: [] })
        continue
      }
      const header = BLOCK_HEADER.exec(line)
      if (header) {
        current = { kind: header[1]!, labels: labelsOf(header[2] ?? ''), line: index + 1, attributes: [] }
        path.length = 0
      }
      continue
    }

    if (line === '}') {
      if (path.length > 0) path.pop()
      else {
        blocks.push(current)
        current = null
      }
      continue
    }
    const nested = BLOCK_HEADER.exec(line)
    if (nested) {
      path.push(nested[1]!)
      continue
    }
    const assignment = ATTRIBUTE.exec(line)
    if (assignment) {
      const value = assignment[2]!.trim()
      attr = {
        path: [...path, assignment[1]!].join('.'),
        value,
        references: referencesIn(value),
        line: index + 1,
      }
      current.attributes.push(attr)
      valueDepth = depthDelta(value)
      if (heredocStart) heredoc = heredocStart[1]!
    }
  }
  return blocks
}

/** Literal value of an attribute: number, boolean, or quoted string without interpolation. */
export function literal(attribute: HclAttribute | undefined): string | number | boolean | undefined {
  if (!attribute) return undefined
  const v = attribute.value
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v)
  if (v === 'true' || v === 'false') return v === 'true'
  const str = /^"((?:[^"\\$]|\\.)*)"$/.exec(v)
  return str ? str[1] : undefined
}
