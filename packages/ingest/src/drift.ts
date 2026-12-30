/**
 * Where a design and its code have drifted apart. Compares the design with a fresh
 * read of the code and gives one entry per difference, each with the commands that
 * make the design match the code. Nothing is applied here: the user accepts entries
 * one by one, and comparing again after each shows what is left.
 */
import { applyCommand, getComponentTypeDef, productOf, readCodeMap, readFlows, type AalCommand, type AalComponent, type AalDocument } from '@artimus/aal-spec'
import { codeMetadata } from './code-metadata'

export type DriftKind = 'onlyCode' | 'onlyDesign' | 'different'

export interface DriftItem {
  id: string
  kind: DriftKind
  title: string
  detail: string
  /** Entities of the design to show; empty when it is not in there yet. */
  entityIds: string[]
  commands: AalCommand[]
}

export interface Drift {
  items: DriftItem[]
  /** How many components are in both. None: most likely the wrong file. */
  matched: number
}

type Ingest = { key?: unknown; synthetic?: unknown; assumedConfig?: unknown; stale?: unknown }
const ingestOf = (c: { metadata: Record<string, unknown> }): Ingest => (typeof c.metadata.ingest === 'object' && c.metadata.ingest !== null ? c.metadata.ingest : {})
const plain = (name: string): string => name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
const label = (type: string): string => getComponentTypeDef(type)?.label ?? type
const RIGHT_OF_DESIGN = 320
const ROW = 110

export function driftOf(design: AalDocument, fresh: AalDocument): Drift {
  const pairs = matchComponents(design, fresh)
  const designIds = new Set(pairs.values())
  const byId = new Map(design.components.map((c) => [c.id, c]))
  const freshById = new Map(fresh.components.map((c) => [c.id, c]))
  const freshIdOf = new Map([...pairs].map(([f, d]) => [d, f]))
  const items: DriftItem[] = []

  const takenIds = new Set(design.components.map((c) => c.id))
  const takenConnections = new Set(design.connections.map((k) => k.id))
  const drawn = new Set(design.connections.map((k) => `${k.from}>${k.to}`))
  const inCode = new Set(fresh.connections.flatMap((k) => (pairs.has(k.from) && pairs.has(k.to) ? [`${pairs.get(k.from)}>${pairs.get(k.to)}`] : [])))
  const connect = (k: AalDocument['connections'][number], from: string, to: string): AalCommand => ({ op: 'connect', connection: { ...k, id: uniqueId(`${from}-to-${to}`, takenConnections), from, to } })

  // Only in the code.
  const left = design.components.length ? Math.max(...design.components.map((c) => c.position.x)) + RIGHT_OF_DESIGN : 0
  let top = design.components.length ? Math.min(...design.components.map((c) => c.position.y)) : 0
  for (const f of fresh.components) {
    if (pairs.has(f.id) || ingestOf(f).synthetic) continue
    const id = uniqueId(f.id, takenIds)
    const links = fresh.connections.flatMap((k) => {
      const other = pairs.get(k.from === f.id ? k.to : k.from)
      return other && (k.from === f.id) !== (k.to === f.id) ? [k.from === f.id ? connect(k, id, other) : connect(k, other, id)] : []
    })
    items.push({
      id: `code:${f.id}`, kind: 'onlyCode', title: f.name, detail: `${label(f.type)}${foundAt(f)}`, entityIds: [],
      commands: [{ op: 'addComponent', component: { ...f, id, position: { x: left, y: top } } }, ...links],
    })
    top += ROW
  }
  for (const k of fresh.connections) {
    const [from, to] = [pairs.get(k.from), pairs.get(k.to)]
    if (!from || !to || drawn.has(`${from}>${to}`) || ingestOf(k).synthetic) continue
    items.push({ id: `code:${k.id}`, kind: 'onlyCode', title: `${byId.get(from)!.name} → ${byId.get(to)!.name}`, detail: `Connection${foundAt(k)}`, entityIds: [from], commands: [connect(k, from, to)] })
  }

  // Only in the design. Users are never in the code.
  for (const c of design.components) {
    if (designIds.has(c.id) || c.type === 'client' || ingestOf(c).synthetic) continue
    items.push({ id: `design:${c.id}`, kind: 'onlyDesign', title: c.name, detail: `${label(c.type)}. ${ingestOf(c).key ? 'It was in the code before.' : 'Added by hand.'}`, entityIds: [c.id], commands: [{ op: 'removeComponent', id: c.id }] })
  }
  for (const k of design.connections) {
    const [from, to] = [byId.get(k.from), byId.get(k.to)]
    if (!from || !to || !designIds.has(k.from) || !designIds.has(k.to) || from.type === 'client' || k.type === 'replication' || inCode.has(`${k.from}>${k.to}`)) continue
    items.push({ id: `design:${k.id}`, kind: 'onlyDesign', title: `${from.name} → ${to.name}`, detail: `Connection. ${'source' in k.metadata ? 'It was in the code before.' : 'Added by hand.'}`, entityIds: [k.id], commands: [{ op: 'disconnect', id: k.id }] })
  }

  // In both, but not the same.
  for (const [designId, freshId] of freshIdOf) {
    const [c, f] = [byId.get(designId)!, freshById.get(freshId)!]
    const differ = (id: string, detail: string, patch: Extract<AalCommand, { op: 'updateComponent' }>['patch']): void =>
      void items.push({ id: `differs:${c.id}:${id}`, kind: 'different', title: c.name, detail, entityIds: [c.id], commands: [{ op: 'updateComponent', id: c.id, patch }] })
    if (f.type !== c.type) differ('type', `The design says ${label(c.type)}, the code says ${label(f.type)}.`, { type: f.type })
    const [chosen, found] = [productOf(c), productOf(f)]
    if (chosen && found && chosen.id !== found.id) differ('product', `The design says ${chosen.name}, the code says ${found.name}.`, { product: found.id })
    const assumed = ingestOf(f).assumedConfig
    for (const [key, value] of Object.entries(f.config)) {
      // Default numbers are not something the code says.
      if ((Array.isArray(assumed) && assumed.includes(key)) || JSON.stringify(c.config[key]) === JSON.stringify(value)) continue
      differ(key, `${key}: ${c.config[key] === undefined ? 'not set in the design' : `the design says ${JSON.stringify(c.config[key])}`}, the code says ${JSON.stringify(value)}.`, { config: { [key]: value } })
    }
    if (ingestOf(c).stale === true) {
      const { stale: _stale, ...ingest } = ingestOf(c)
      void _stale
      differ('stale', 'Marked as gone from the code, but it is there again.', { metadata: { ingest } })
    }
  }
  for (const k of design.connections) {
    const f = fresh.connections.find((x) => pairs.get(x.from) === k.from && pairs.get(x.to) === k.to)
    if (!f || f.type === k.type || ingestOf(f).synthetic || k.type === 'replication') continue
    items.push({
      id: `differs:${k.id}`, kind: 'different', title: `${byId.get(k.from)!.name} → ${byId.get(k.to)!.name}`, detail: `The design says ${k.type}, the code says ${f.type}.`, entityIds: [k.id],
      commands: [{ op: 'updateConnection', id: k.id, patch: { type: f.type } }],
    })
  }
  const paths = driftOfPaths(design, fresh, pairs)
  if (paths) items.push(paths)
  return { items, matched: [...pairs.keys()].filter((id) => !ingestOf(freshById.get(id)!).synthetic).length }
}

/** Fresh id → design id: by what the code reader recorded, else by the same name. */
function matchComponents(design: AalDocument, fresh: AalDocument): Map<string, string> {
  const pairs = new Map<string, string>()
  const free = new Map(design.components.map((c) => [c.id, c]))
  const take = (f: AalComponent, c: AalComponent | undefined): void => {
    if (!c) return
    pairs.set(f.id, c.id)
    free.delete(c.id)
  }
  for (const f of fresh.components) {
    const { key } = ingestOf(f)
    if (key) take(f, [...free.values()].find((c) => ingestOf(c).key === key))
  }
  for (const f of fresh.components) if (!pairs.has(f.id)) take(f, [...free.values()].find((c) => plain(c.name) === plain(f.name) || (f.type === 'client' && c.type === 'client')))
  return pairs
}

/** APIs, jobs, classes, and methods are one entry: they are replaced together. */
function driftOfPaths(design: AalDocument, fresh: AalDocument, pairs: ReadonlyMap<string, string>): DriftItem | null {
  const next = codeMetadata(fresh, (id) => pairs.get(id))
  // Read back the way the design is, so only real differences count.
  const after = { ...design, metadata: { ...next } } as AalDocument
  const [had, has] = [readFlows(design), readFlows(after)]
  if (JSON.stringify([had, readCodeMap(design)]) === JSON.stringify([has, readCodeMap(after)])) return null
  const names = (flows: typeof had): Set<string> => new Set(flows.map((f) => f.name))
  const added = [...names(has)].filter((n) => !names(had).has(n))
  const removed = [...names(had)].filter((n) => !names(has).has(n))
  const detail = [added.length ? `New: ${added.join(', ')}.` : '', removed.length ? `Gone: ${removed.join(', ')}.` : ''].filter(Boolean).join(' ')
  return {
    id: 'paths', kind: 'different', title: 'APIs, jobs, and classes', detail: detail || 'The same APIs and jobs, but the code behind them has changed.', entityIds: [],
    commands: [{ op: 'updateMetadata', patch: { flows: next.flows ?? null, codeMap: next.codeMap ?? null } }],
  }
}

/** Every entry of `kind`, also those that only show up once others are accepted. */
export function acceptAll(design: AalDocument, fresh: AalDocument, kind: DriftKind): AalCommand[] {
  const commands: AalCommand[] = []
  let doc = design
  for (let round = 0; round < 5; round++) {
    const next = driftOf(doc, fresh).items.filter((i) => i.kind === kind).flatMap((i) => i.commands)
    if (next.length === 0) break
    const result = applyCommand(doc, { op: 'batch', commands: next })
    if (!result.ok) break
    commands.push(...next)
    doc = result.doc
  }
  return commands
}

function foundAt(entity: { metadata: Record<string, unknown> }): string {
  const source = entity.metadata.source
  if (typeof source !== 'object' || source === null || !('file' in source)) return ''
  return `, in ${String(source.file)}${'line' in source ? `:${String(source.line)}` : ''}`
}

function uniqueId(base: string, taken: Set<string>): string {
  let id = base
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`
  taken.add(id)
  return id
}
