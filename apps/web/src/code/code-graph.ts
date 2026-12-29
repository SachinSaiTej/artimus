/**
 * The pictures of the code levels, worked out from the code map: a service as its
 * classes grouped by what they do, and a class as its methods with who calls them
 * and what they call. Pure, with fixed sizes, so the same code always looks the same.
 */
import { readCodeMap, type AalDocument, type CodeMethod, type CodeService, type CodeUnit, type CodeUnitRole } from '@artimus/aal-spec'

export const ROLE_TITLE: Record<CodeUnitRole, string> = { entry: 'Entry points', logic: 'Business logic', data: 'Data access', outside: 'Outside calls', other: 'Other' }

const cache = new WeakMap<AalDocument, CodeService[]>()

export function codeServices(doc: AalDocument): CodeService[] {
  const known = cache.get(doc)
  if (known) return known
  const services = readCodeMap(doc)
  cache.set(doc, services)
  return services
}

/** The code a component runs. Workers and timers run the code of their service. */
export function codeOf(doc: AalDocument, component: string): CodeService | undefined {
  const services = codeServices(doc).filter((s) => s.units.length > 0)
  return services.find((s) => s.components[0] === component) ?? services.find((s) => s.components.includes(component))
}

export interface MethodRef {
  unit: CodeUnit
  method: CodeMethod
}

export interface CodeIndex {
  service: CodeService
  units: ReadonlyMap<string, CodeUnit>
  methods: ReadonlyMap<string, MethodRef>
  /** Method id → where it is called from. */
  callers: ReadonlyMap<string, readonly (MethodRef & { line: number; oneOf: boolean })[]>
}

const indexes = new WeakMap<CodeService, CodeIndex>()

export function indexOf(service: CodeService): CodeIndex {
  const known = indexes.get(service)
  if (known) return known
  const methods = new Map(service.units.flatMap((unit) => unit.methods.map((method) => [method.id, { unit, method }] as const)))
  const callers = new Map<string, (MethodRef & { line: number; oneOf: boolean })[]>()
  for (const ref of methods.values())
    for (const call of ref.method.calls)
      for (const to of call.to ?? []) callers.set(to, [...(callers.get(to) ?? []), { ...ref, line: call.line, oneOf: call.to!.length > 1 }])
  const index = { service, units: new Map(service.units.map((u) => [u.id, u])), methods, callers }
  indexes.set(service, index)
  return index
}

/** `create(order: Order): Order` */
export function signature(method: CodeMethod): string {
  if (method.inherited) return `${method.name}(…)`
  return `${method.name}(${method.params.map((p) => (p.type ? `${p.name}: ${p.type}` : p.name)).join(', ')})${method.returns ? `: ${method.returns}` : ''}`
}

/** `oneOf`: the code does not say which of several implementations runs. */
export interface CodeEdge {
  id: string
  from: string
  to: string
  kind: 'call' | 'oneOf' | 'inherits'
  async?: boolean
  /** Method rows it starts and ends at (class view). */
  fromMethod?: string
  toMethod?: string
}

export type CodeNode = { id: string; x: number; y: number; width: number; height: number } & (
  | { kind: 'title'; title: string; count: number }
  | { kind: 'unit'; unit: CodeUnit; lines: string[] }
  /** The class being looked at. */
  | { kind: 'focus'; unit: CodeUnit; methods: CodeMethod[] }
  /** A database, another service, an outside system. */
  | { kind: 'system'; component: string; lines: string[] }
)

export interface CodePicture {
  nodes: CodeNode[]
  edges: CodeEdge[]
  /** How many classes and methods the "show" switch would add. */
  hidden: number
}

export const systemNode = (component: string): string => `system:${component}`
export const unitNode = (unit: string): string => `unit:${unit}`

const CARD = { width: 232, height: 56 }
const ROW = 78
const COLUMN = 320
const TITLE = { width: CARD.width, height: 26 }
const MAX_ROWS = 10

class Edges {
  readonly all = new Map<string, CodeEdge>()
  add(edge: Omit<CodeEdge, 'id'>): void {
    const id = [edge.kind === 'inherits' ? 'inherits' : 'call', edge.fromMethod ?? edge.from, edge.toMethod ?? edge.to].join(' > ')
    const known = this.all.get(id)
    // A certain call says more than a possible one.
    if (!known || (known.kind === 'oneOf' && edge.kind === 'call')) this.all.set(id, { id, ...edge })
  }
}

export function serviceView(index: CodeIndex, showMinor: boolean): CodePicture {
  const { service, methods } = index
  const shown = service.units.filter((u) => showMinor || !u.minor)
  const visible = new Set(shown.map((u) => u.id))
  const edges = new Edges()
  const systems: string[] = []
  for (const unit of shown) {
    for (const base of unit.bases ?? []) if (base.unit && visible.has(base.unit)) edges.add({ from: unitNode(unit.id), to: unitNode(base.unit), kind: 'inherits' })
    for (const { calls } of unit.methods) {
      for (const call of calls) {
        for (const to of call.to ?? []) {
          const target = methods.get(to)!
          if (target.unit === unit || !visible.has(target.unit.id) || (target.method.minor && !showMinor)) continue
          edges.add({ from: unitNode(unit.id), to: unitNode(target.unit.id), kind: call.to!.length > 1 ? 'oneOf' : 'call' })
        }
        if (call.reach && !service.components.includes(call.reach.component)) {
          if (!systems.includes(call.reach.component)) systems.push(call.reach.component)
          edges.add({ from: unitNode(unit.id), to: systemNode(call.reach.component), kind: 'call', ...(call.reach.async ? { async: true } : {}) })
        }
      }
    }
  }
  const all = [...edges.all.values()]

  const nodes: CodeNode[] = []
  const rank = new Map<string, number>()
  /** Next to what calls them, so lines stay short. */
  const ordered = <T>(items: readonly T[], idOf: (item: T) => string): T[] => {
    const weight = (item: T, i: number): number => {
      const from = all.filter((e) => e.to === idOf(item) && e.kind !== 'inherits').flatMap((e) => rank.get(e.from) ?? [])
      return from.length ? from.reduce((a, b) => a + b, 0) / from.length : 1000 + i
    }
    return items.map((item, i) => ({ item, w: weight(item, i) })).sort((a, b) => a.w - b.w).map((x) => x.item)
  }
  const cards = (items: readonly CodeNode[], x: number, y: number, columns: number): number => {
    const rows = Math.ceil(items.length / columns)
    items.forEach((node, i) => {
      nodes.push({ ...node, x: x + Math.floor(i / rows) * (CARD.width + 24), y: y + (i % rows) * ROW })
      rank.set(node.id, y + (i % rows) * ROW)
    })
    return y + rows * ROW
  }
  const unitCard = (unit: CodeUnit): CodeNode => ({ id: unitNode(unit.id), kind: 'unit', unit, lines: [summaryOf(unit, showMinor)], x: 0, y: 0, ...CARD })
  let x = 0
  let bottom = 0
  const lane = (roles: readonly CodeUnitRole[]): void => {
    let y = 0
    let widest = 0
    for (const role of roles) {
      const units = ordered(shown.filter((u) => u.role === role), (u) => unitNode(u.id))
      if (units.length === 0) continue
      const columns = Math.ceil(units.length / MAX_ROWS)
      nodes.push({ id: `title:${role}`, kind: 'title', title: ROLE_TITLE[role], count: units.length, x, y, ...TITLE })
      y = cards(units.map(unitCard), x, y + 38, columns) + 24
      widest = Math.max(widest, columns)
    }
    if (widest > 0) x += COLUMN + (widest - 1) * (CARD.width + 24)
    bottom = Math.max(bottom, y)
  }
  lane(['entry'])
  lane(['logic'])
  lane(['data', 'outside'])
  if (systems.length > 0) {
    nodes.push({ id: 'title:systems', kind: 'title', title: 'Outside this service', count: systems.length, x, y: 0, ...TITLE })
    bottom = Math.max(bottom, cards(ordered(systems, systemNode).map((component): CodeNode => ({ id: systemNode(component), kind: 'system', component, lines: [], x: 0, y: 0, ...CARD })), x, 38, 1) + 24)
  }
  const other = shown.filter((u) => u.role === 'other')
  if (other.length > 0) {
    nodes.push({ id: 'title:other', kind: 'title', title: ROLE_TITLE.other, count: other.length, x: 0, y: bottom + 12, ...TITLE })
    const perRow = Math.max(3, Math.round(x / COLUMN))
    other.map(unitCard).forEach((node, i) => nodes.push({ ...node, x: (i % perRow) * (CARD.width + 24), y: bottom + 50 + Math.floor(i / perRow) * ROW }))
  }
  return { nodes, edges: all, hidden: service.units.filter((u) => u.minor).length }
}

/** `4 methods · 2 APIs` */
function summaryOf(unit: CodeUnit, showMinor: boolean): string {
  const count = unit.methods.filter((m) => showMinor || !m.minor).length
  const noun = unit.kind === 'file' ? 'function' : 'method'
  const entries = new Set(unit.methods.flatMap((m) => m.entry ?? [])).size
  return [`${count} ${noun}${count === 1 ? '' : 's'}`, ...(entries ? [`${entries} entry point${entries === 1 ? '' : 's'}`] : [])].join(' · ')
}

export const METHOD_ROW = 34
export const FOCUS_HEAD = 58
const FOCUS_WIDTH = 380
const LINE = 17
const MAX_LINES = 4
const linesHeight = (lines: readonly string[]): number => 46 + lines.length * LINE

export function unitView(index: CodeIndex, unit: CodeUnit, showMinor: boolean): CodePicture {
  const { service, units, methods, callers } = index
  const shown = unit.methods.filter((m) => showMinor || !m.minor)
  const edges = new Edges()
  const focus = unitNode(unit.id)
  const left = new Map<string, Set<string>>()
  const right = new Map<string, Set<string>>()
  const mention = (side: Map<string, Set<string>>, id: string, line: string): void => void side.set(id, (side.get(id) ?? new Set()).add(line))

  for (const method of shown) {
    for (const caller of callers.get(method.id) ?? []) {
      if (caller.unit === unit || (caller.method.minor && !showMinor)) continue
      mention(left, caller.unit.id, `${caller.method.name}()`)
      edges.add({ from: `caller:${caller.unit.id}`, to: focus, toMethod: method.id, kind: caller.oneOf ? 'oneOf' : 'call' })
    }
    for (const call of method.calls) {
      for (const to of call.to ?? []) {
        const target = methods.get(to)!
        if (target.unit === unit || (target.method.minor && !showMinor)) continue
        mention(right, unitNode(target.unit.id), `${target.method.name}()`)
        edges.add({ from: focus, fromMethod: method.id, to: `callee:${unitNode(target.unit.id)}`, kind: call.to!.length > 1 ? 'oneOf' : 'call' })
      }
      if (call.reach && !service.components.includes(call.reach.component)) {
        mention(right, systemNode(call.reach.component), call.reach.label)
        edges.add({ from: focus, fromMethod: method.id, to: `callee:${systemNode(call.reach.component)}`, kind: 'call', ...(call.reach.async ? { async: true } : {}) })
      }
    }
  }

  const height = FOCUS_HEAD + Math.max(1, shown.length) * METHOD_ROW + 10
  const nodes: CodeNode[] = [{ id: focus, kind: 'focus', unit, methods: shown, x: 0, y: 0, width: FOCUS_WIDTH, height }]
  const short = (lines: ReadonlySet<string>): string[] => (lines.size > MAX_LINES ? [...[...lines].slice(0, MAX_LINES - 1), `and ${lines.size - MAX_LINES + 1} more`] : [...lines])
  const column = (side: Map<string, Set<string>>, x: number, make: (id: string, lines: string[]) => CodeNode): void => {
    const cards = [...side].map(([id, lines]) => make(id, short(lines)))
    let y = (height - cards.reduce((sum, c) => sum + c.height + 22, -22)) / 2
    for (const card of cards) {
      nodes.push({ ...card, x, y })
      y += card.height + 22
    }
  }
  const box = (lines: string[]) => ({ x: 0, y: 0, width: CARD.width, height: linesHeight(lines) })
  column(left, -COLUMN - 60, (id, lines) => ({ id: `caller:${id}`, kind: 'unit', unit: units.get(id)!, lines, ...box(lines) }))
  column(right, FOCUS_WIDTH + 148, (id, lines) =>
    id.startsWith('system:')
      ? { id: `callee:${id}`, kind: 'system', component: id.slice('system:'.length), lines, ...box(lines) }
      : { id: `callee:${id}`, kind: 'unit', unit: units.get(id.slice('unit:'.length))!, lines, ...box(lines) })

  // What it builds on stands above, what builds on it below.
  const relatives = (list: readonly CodeUnit[], y: number, line: string, inherits: 'up' | 'down'): void =>
    list.forEach((relative, i) => {
      const id = `${inherits}:${relative.id}`
      const lines = [line]
      nodes.push({ id, kind: 'unit', unit: relative, lines, ...box(lines), x: FOCUS_WIDTH / 2 - CARD.width / 2 + (i - (list.length - 1) / 2) * (CARD.width + 24), y })
      edges.add(inherits === 'up' ? { from: focus, to: id, kind: 'inherits' } : { from: id, to: focus, kind: 'inherits' })
    })
  relatives((unit.bases ?? []).flatMap((b) => units.get(b.unit ?? '') ?? []), -linesHeight(['']) - 70, unit.kind === 'interface' ? 'extended by it' : 'built on by it', 'up')
  relatives(service.units.filter((u) => u.bases?.some((b) => b.unit === unit.id)), height + 70, unit.kind === 'interface' ? 'implements it' : 'extends it', 'down')
  return { nodes, edges: [...edges.all.values()], hidden: unit.methods.filter((m) => m.minor).length }
}
