/**
 * Mermaid flowcharts, out and in. Mermaid only knows shapes and lines, so on the way
 * in every component type is a guess, with the reason for it; the user confirms them.
 * What Artimus writes carries the types along as classes, so it comes back unchanged.
 */
import { AAL_VERSION, createEmptyAalDocument, getComponentTypeDef, isKnownComponentType, placements, placesOf, type AalComponent, type AalDocument, type ConnectionType } from '@artimus/aal-spec'

/* --------------------------------- Out ----------------------------------- */

const SHAPES: Record<string, [string, string]> = {
  client: ['([', '])'],
  relational_database: ['[(', ')]'],
  nosql_database: ['[(', ')]'],
  search_index: ['[(', ')]'],
  object_storage: ['[(', ')]'],
  cache: ['[(', ')]'],
  message_queue: ['[[', ']]'],
  event_stream: ['[[', ']]'],
  load_balancer: ['{{', '}}'],
  api_gateway: ['{{', '}}'],
}
const LINES: Record<ConnectionType, string> = { synchronous: '-->', asynchronous: '-.->', replication: '==>' }

/** Mermaid has no escape character, only entities. */
const quoted = (text: string): string => `"${text.replace(/&/g, '#amp;').replace(/"/g, '#quot;').replace(/</g, '#lt;').replace(/>/g, '#gt;').replace(/\s+/g, ' ').trim() || ' '}"`

export function toMermaid(doc: AalDocument): string {
  const idOf = new Map(doc.components.map((c, i) => [c.id, `n${i + 1}`]))
  const node = (c: AalComponent): string => {
    const [open, close] = SHAPES[c.type] ?? ['[', ']']
    return `${idOf.get(c.id)}${open}${quoted(c.name)}${close}${/^\w+$/.test(c.type) ? `:::${c.type}` : ''}`
  }
  const lines = ['---', `title: ${JSON.stringify(doc.system.name)}`, '---', 'flowchart LR']
  const places = placesOf(doc)
  const where = placements(doc)
  // A box can only be in one frame here; with copies in several zones it stands in what they share.
  const frameOf = (c: AalComponent): string | undefined => {
    const own = where.get(c.id) ?? []
    if (own.length <= 1) return own[0]?.id
    const regions = new Set(own.map((p) => (p.kind === 'zone' ? p.parentId : p.id)))
    return regions.size === 1 ? [...regions][0] : undefined
  }
  const frames = new Map(places.map((p, i) => [p.id, `p${i + 1}`]))
  const draw = (parent: string | undefined, indent: string): void => {
    for (const p of places) {
      const above = p.kind === 'zone' && frames.has(p.parentId ?? '') ? p.parentId : undefined
      if (above !== parent) continue
      lines.push(`${indent}subgraph ${frames.get(p.id)}[${quoted(p.name)}]`)
      for (const c of doc.components) if (frameOf(c) === p.id) lines.push(`${indent}  ${node(c)}`)
      if (p.kind === 'region') draw(p.id, `${indent}  `)
      lines.push(`${indent}end`)
    }
  }
  for (const c of doc.components) if (!frames.has(frameOf(c) ?? '')) lines.push(`  ${node(c)}`)
  draw(undefined, '  ')
  for (const k of doc.connections) {
    if (!idOf.has(k.from) || !idOf.has(k.to)) continue
    lines.push(`  ${idOf.get(k.from)} ${LINES[k.type]}${k.protocol ? `|${quoted(k.protocol)}|` : ''} ${idOf.get(k.to)}`)
  }
  return lines.join('\n') + '\n'
}

/* ---------------------------------- In ----------------------------------- */

export interface MermaidNode {
  id: string
  name: string
  /** The type it most likely is. */
  type: string
  /** Why, in plain words. */
  because: string
  /** False when nothing pointed to a type. */
  sure: boolean
  frame?: string
}

export interface MermaidFrame {
  id: string
  name: string
  parent?: string
  /** Null: a frame that only groups, which Artimus does not draw. */
  kind: 'region' | 'zone' | null
}

export interface MermaidChart {
  title?: string
  nodes: MermaidNode[]
  edges: { from: string; to: string; type: ConnectionType; label?: string }[]
  frames: MermaidFrame[]
  /** Lines that were not understood. */
  skipped: string[]
}

export type MermaidResult = { ok: true; chart: MermaidChart } | { ok: false; error: string }

export const MAX_MERMAID_LENGTH = 300_000
const MAX_NODES = 500
const MAX_EDGES = 2000

/** Longest opening first: `[(` before `[`. */
const BRACKETS: [open: string, close: string, shape: string][] = [
  ['(((', ')))', 'circle'], ['([', '])', 'stadium'], ['[[', ']]', 'subroutine'], ['[(', ')]', 'cylinder'], ['((', '))', 'circle'], ['{{', '}}', 'hexagon'],
  ['[/', '/]', 'box'], ['[\\', '\\]', 'box'], ['[/', '\\]', 'box'], ['[\\', '/]', 'box'], ['[', ']', 'box'], ['(', ')', 'box'], ['{', '}', 'diamond'], ['>', ']', 'box'],
]
const IGNORED = /^(classDef|class|style|linkStyle|click|direction|accTitle|accDescr|title)\b/

/** By name first: a cylinder called Redis is a cache. */
const BY_NAME: [RegExp, string][] = [
  [/\b(redis|memcached?|valkey|cache)\b/i, 'cache'],
  [/\b(kafka|kinesis|pulsar|event (stream|bus|hub)|eventbridge|redpanda)\b/i, 'event_stream'],
  [/\b(rabbitmq|sqs|queue|activemq|pub\/?sub|nats|celery)\b/i, 'message_queue'],
  [/\b(elasticsearch|opensearch|solr|search index|algolia)\b/i, 'search_index'],
  [/\b(s3|gcs|blob|bucket|object stor(e|age)|minio)\b/i, 'object_storage'],
  [/\b(mongo(db)?|dynamo(db)?|cassandra|firestore|cosmos|nosql|couchbase|scylla)\b/i, 'nosql_database'],
  [/\b(postgres(ql)?|mysql|mariadb|oracle|sql|rds|aurora|database|db)\b|\w(db|_db)\b/i, 'relational_database'],
  [/\b(api gateway|gateway|kong)\b/i, 'api_gateway'],
  [/\b(load balancer|lb|alb|elb|nginx|haproxy|envoy|ingress)\b/i, 'load_balancer'],
  [/\b(cdn|cloudfront|cloudflare|fastly|akamai)\b/i, 'cdn'],
  [/\b(dns|route ?53)\b/i, 'dns'],
  [/\b(waf|firewall)\b/i, 'firewall'],
  [/\b(lambda|cloud function|serverless|function)\b/i, 'serverless_function'],
  [/\b(cron|scheduler|timer)\b/i, 'scheduler'],
  [/\b(worker|consumer|processor|job)\b/i, 'worker'],
  [/\b(client|users?|browser|mobile|web app|customer|frontend|app)\b/i, 'client'],
  [/\b(service|server|api|backend|svc)\b/i, 'service'],
]

function guess(name: string, shape: string, classes: readonly string[]): Pick<MermaidNode, 'type' | 'because' | 'sure'> {
  const given = classes.find(isKnownComponentType)
  if (given) return { type: given, because: 'given in the file', sure: true }
  const match = BY_NAME.map(([pattern, type]) => ({ type, word: pattern.exec(name)?.[0] })).find((m) => m.word)
  if (match) return { type: match.type, because: `the name says “${match.word}”`, sure: true }
  if (shape === 'cylinder') return { type: 'relational_database', because: 'drawn as a cylinder', sure: true }
  return { type: 'service', because: 'nothing points to a type', sure: false }
}

function frameKind(name: string): MermaidFrame['kind'] {
  if (/\b(zone|az)\b|\b[a-z]{2}(-[a-z]+)+-?\d[a-f]\b/i.test(name)) return 'zone'
  if (/\bregion\b|\b(us|eu|ap|ca|sa|me|af|il|asia|europe|australia)-[a-z]+-?\d\b/i.test(name)) return 'region'
  return null
}

const ENTITIES: Record<string, string> = { quot: '"', amp: '&', lt: '<', gt: '>', nbsp: ' ' }

function textOf(raw: string): string {
  let text = raw.trim()
  if (/^".*"$/s.test(text)) text = text.slice(1, -1)
  text = text.replace(/^`(.*)`$/s, '$1').replace(/<br\s*\/?>/gi, ' ').replace(/<\/?[a-z][^<>]*>/gi, '')
  return text
    .replace(/[#&](\w+);/g, (whole, name: string) => ENTITIES[name] ?? (/^\d{1,6}$/.test(name) && Number(name) <= 0x10ffff ? String.fromCodePoint(Number(name)) : whole))
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200)
}

/** Reads one line from left to right. */
class Reader {
  at = 0
  readonly line: string
  constructor(line: string) {
    this.line = line
  }
  space(): void {
    while (/\s/.test(this.line[this.at] ?? '')) this.at++
  }
  get done(): boolean {
    return this.at >= this.line.length
  }
  take(pattern: RegExp): RegExpExecArray | null {
    const sticky = new RegExp(pattern.source, `${pattern.flags.replace('y', '')}y`)
    sticky.lastIndex = this.at
    const match = sticky.exec(this.line)
    if (match) this.at = sticky.lastIndex
    return match
  }
  /** Text up to `close`, not looking inside quotes. */
  until(close: string): string | null {
    let quoted = false
    for (let i = this.at; i < this.line.length; i++) {
      if (this.line[i] === '"') quoted = !quoted
      if (quoted || !this.line.startsWith(close, i)) continue
      const text = this.line.slice(this.at, i)
      this.at = i + close.length
      return text
    }
    return null
  }
}

interface Raw { id: string; name?: string; shape: string; classes: string[]; frame?: string }

export function parseMermaid(source: string): MermaidResult {
  if (source.length > MAX_MERMAID_LENGTH) return { ok: false, error: 'This text is too long.' }
  const block = (/```mermaid\s*\n([\s\S]*?)```/.exec(source)?.[1] ?? source).replace(/\r\n?/g, '\n')
  const front = /^\s*---\n([\s\S]*?)\n\s*---\s*\n/.exec(block)
  const title = titleOf(front?.[1] ?? '')
  const text = front ? block.slice(front[0].length) : block
  const lines = text.replace(/%%\{[\s\S]*?\}%%/g, '').split('\n').map((l) => l.replace(/^\s*%%.*$/, '').trim()).filter(Boolean)
  const header = lines[0] ?? ''
  if (!/^(flowchart|graph)\b/.test(header)) {
    const kind = /^\w+/.exec(header)?.[0]
    return { ok: false, error: kind ? `Only flowcharts can be imported. This starts with “${kind}”.` : 'There is no Mermaid text here.' }
  }
  const nodes = new Map<string, Raw>()
  const edges: MermaidChart['edges'] = []
  const frames: MermaidFrame[] = []
  const skipped: string[] = []
  const open: string[] = []
  const classLines: [string[], string][] = []

  const node = (r: Reader): string | null => {
    const id = r.take(/[\p{L}\p{N}_](?:[\p{L}\p{N}_.]|-(?![-.>]))*/u)?.[0]
    if (!id) return null
    const known: Raw = nodes.get(id) ?? { id, shape: 'box', classes: [], ...(open.length ? { frame: open.at(-1)! } : {}) }
    nodes.set(id, known)
    const shaped = r.take(/@\{([^}]*)\}/)
    if (shaped) {
      const field = (name: string) => new RegExp(`\\b${name}\\s*:\\s*("[^"]*"|[^,]+)`).exec(shaped[1]!)?.[1]
      if (field('label')) known.name = textOf(field('label')!)
      if (/^"?(cyl|cylinder|db|database|disk|lin-cyl|das|h-cyl)/.test(field('shape')?.trim() ?? '')) known.shape = 'cylinder'
    }
    for (const [start, close, shape] of BRACKETS) {
      if (!r.line.startsWith(start, r.at)) continue
      const from = r.at
      r.at += start.length
      const label = r.until(close)
      if (label === null) {
        r.at = from
        continue
      }
      known.name = textOf(label)
      known.shape = shape
      break
    }
    for (let c = r.take(/:::([\w-]+)/); c; c = r.take(/:::([\w-]+)/)) known.classes.push(c[1]!)
    return id
  }
  const group = (r: Reader): string[] | null => {
    const ids: string[] = []
    do {
      r.space()
      const id = node(r)
      if (!id) return null
      ids.push(id)
      r.space()
    } while (r.take(/&/))
    return ids
  }
  const arrow = (r: Reader): { type: ConnectionType; label?: string; back: boolean; both: boolean } | null => {
    r.space()
    const back = r.take(/[<xo](?=[-=]{2}|-\.)/)?.[0] === '<'
    // With the text in the middle: `-- text -->`, `-. text .->`, `== text ==>`.
    const middle = r.take(/--\s*([^-\s>|=.][^|]*?)\s*-{2,}([>xo])?|-\.\s*([^-\s>|.][^|]*?)\s*\.+-([>xo])?|==\s*([^=\s>|][^|]*?)\s*={2,}([>xo])?/)
    const plain = middle ? null : r.take(/-{2,}([>xo](?=[\s|"\p{L}\p{N}_]|$))?|-\.+-([>xo])?|={2,}([>xo])?|~{3,}/u)
    const match = middle ?? plain
    if (!match) return null
    const type: ConnectionType = match[0].startsWith('=') ? 'replication' : match[0].startsWith('-.') ? 'asynchronous' : 'synchronous'
    let label = middle ? textOf(middle[1] ?? middle[3] ?? middle[5] ?? '') : undefined
    r.space()
    if (r.take(/\|/)) label = textOf(r.until('|') ?? '')
    const forward = /[>xo]$/.test(match[0])
    return { type, ...(label ? { label } : {}), back: back && !forward, both: back && forward }
  }

  const statements = lines.slice(1).flatMap(splitStatements)
  const rest = header.replace(/^(flowchart|graph)(-elk)?\s*(TB|TD|BT|RL|LR)?\s*;?/, '').trim()
  for (const line of rest ? [...splitStatements(rest), ...statements] : statements) {
    const frame = /^subgraph\b\s*(.*)$/.exec(line)
    if (frame) {
      const named = /^([^\s["]+)\s*\[(.*)\]$/.exec(frame[1]!)
      const name = textOf(named ? named[2]! : frame[1]!) || `Group ${frames.length + 1}`
      const id = named?.[1] ?? (textOf(frame[1]!) || `group-${frames.length + 1}`)
      frames.push({ id, name, kind: frameKind(name), ...(open.length ? { parent: open.at(-1)! } : {}) })
      open.push(id)
      continue
    }
    if (/^end\b/.test(line)) {
      open.pop()
      continue
    }
    const classes = /^class\s+([\w,\s.-]+?)\s+([\w-]+)$/.exec(line)
    if (classes) classLines.push([classes[1]!.split(',').map((x) => x.trim()), classes[2]!])
    if (IGNORED.test(line)) continue
    const r = new Reader(line)
    let from = group(r)
    let understood = from !== null
    while (from && !r.done) {
      const link = arrow(r)
      const to = link && group(r)
      if (!link || !to) {
        understood = false
        break
      }
      for (const a of from) {
        for (const b of to) {
          const one = { type: link.type, ...(link.label ? { label: link.label } : {}) }
          if (!link.back) edges.push({ from: a, to: b, ...one })
          if (link.back || link.both) edges.push({ from: b, to: a, ...one })
        }
      }
      from = to
      r.space()
    }
    if (!understood) skipped.push(line.slice(0, 120))
    if (nodes.size > MAX_NODES || edges.length > MAX_EDGES) return { ok: false, error: `This chart is too large. Up to ${MAX_NODES} boxes and ${MAX_EDGES} lines can be imported.` }
  }
  for (const [ids, name] of classLines) for (const id of ids) nodes.get(id)?.classes.push(name)

  // A line to a frame has no single box it belongs to.
  const frameIds = new Set(frames.map((f) => f.id))
  const toFrame = edges.filter((e) => frameIds.has(e.from) || frameIds.has(e.to))
  for (const e of toFrame) skipped.push(`${e.from} → ${e.to}: one end is a group, not a box`)
  for (const id of frameIds) nodes.delete(id)
  if (nodes.size === 0) return { ok: false, error: 'No boxes were found in this text.' }
  return {
    ok: true,
    chart: {
      ...(title ? { title } : {}),
      nodes: [...nodes.values()].map(({ id, name, shape, classes, frame }) => ({ id, name: name || id, ...guess(name || id, shape, classes), ...(frame ? { frame } : {}) })),
      edges: edges.filter((e) => !toFrame.includes(e)),
      frames,
      skipped,
    },
  }
}

function titleOf(front: string): string {
  const raw = /^\s*title:\s*(.+)$/m.exec(front)?.[1]?.trim() ?? ''
  try {
    return raw.startsWith('"') ? String(JSON.parse(raw)).slice(0, 200) : textOf(raw)
  } catch {
    return textOf(raw)
  }
}

/** By `;` and not inside quotes. Entities such as `#quot;` end with one too. */
function splitStatements(line: string): string[] {
  const out: string[] = []
  let quoted = false
  let start = 0
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '"') quoted = !quoted
    if (line[i] !== ';' || quoted || /[#&]\w+$/.test(line.slice(start, i))) continue
    out.push(line.slice(start, i))
    start = i + 1
  }
  return [...out, line.slice(start)].map((s) => s.trim()).filter(Boolean)
}

/** The design, once the types are confirmed. Positions are left to auto-layout. */
export function chartToDocument(chart: MermaidChart, name: string, types: ReadonlyMap<string, string>): AalDocument {
  const doc = createEmptyAalDocument({ id: 'system', name })
  const idOf = new Map(chart.nodes.map((n, i) => [n.id, `c${i + 1}`]))
  doc.aalVersion = AAL_VERSION
  doc.components = chart.nodes.map((n) => {
    const type = types.get(n.id) ?? n.type
    return { id: idOf.get(n.id)!, type, name: n.name, position: { x: 0, y: 0 }, config: { ...getComponentTypeDef(type)?.defaultConfig }, metadata: {} }
  })
  const drawn = new Set<string>()
  for (const e of chart.edges) {
    const key = `${e.from}>${e.to}>${e.type}`
    if (e.from === e.to || drawn.has(key)) continue
    drawn.add(key)
    doc.connections.push({ id: `k${drawn.size}`, from: idOf.get(e.from)!, to: idOf.get(e.to)!, type: e.type, ...(e.label ? { protocol: e.label } : {}), config: {}, metadata: {} })
  }
  const placeOf = new Map(chart.frames.filter((f) => f.kind).map((f, i) => [f.id, `place${i + 1}`]))
  const parentOf = (id: string | undefined): string | undefined => chart.frames.find((f) => f.id === id)?.parent
  const nearest = (id: string | undefined): string | undefined => {
    for (let at = id, steps = 0; at && steps < 50; at = parentOf(at), steps++) if (placeOf.has(at)) return at
    return undefined
  }
  doc.groups = chart.frames.flatMap((f) => {
    const id = placeOf.get(f.id)
    if (!id || !f.kind) return []
    const above = f.kind === 'zone' ? nearest(f.parent) : undefined
    const region = above && chart.frames.find((x) => x.id === above)?.kind === 'region' ? placeOf.get(above) : undefined
    return [{ id, name: f.name, kind: f.kind, ...(region ? { parentId: region } : {}), componentIds: chart.nodes.filter((n) => nearest(n.frame) === f.id).map((n) => idOf.get(n.id)!), metadata: {} }]
  })
  return doc
}
