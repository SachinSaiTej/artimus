/**
 * Re-ingest merge. Entities are matched by provenance key (`metadata.ingest.key`;
 * connections by the keys of their endpoints), never by id, so renames and
 * manual edits survive. Rules:
 *  - Manual edits win: names, types, positions, config, scenarios, groups, and
 *    connections you added are kept as they are.
 *  - Provenance (`metadata.source`) is refreshed on everything still detected.
 *  - New detections are added, placed to the right of the existing diagram.
 *  - Ingested entities no longer detected get `metadata.ingest.stale = true`
 *    (an INGEST_STALE warning); nothing is deleted. Reappearing clears it.
 * Everything is applied to the previous document as one validated batch.
 */
import {
  applyCommand,
  CODE_MAP_VERSION,
  diffDocuments,
  readCodeMap,
  readFlows,
  type AalCommand,
  type AalComponent,
  type AalConnection,
  type AalDiff,
  type AalDocument,
} from '@artimus/aal-spec'
import { computeLayout } from '@artimus/layout'
import { mapCodeComponents } from './code-components'
import { IngestError } from './assemble'

type Ingest = { key?: string; stale?: boolean; synthetic?: boolean; [k: string]: unknown }

const ingestOf = (metadata: Record<string, unknown>): Ingest =>
  typeof metadata.ingest === 'object' && metadata.ingest !== null ? (metadata.ingest as Ingest) : {}
const keyOf = (c: AalComponent): string | undefined => ingestOf(c.metadata).key
const isIngested = (k: AalConnection): boolean => 'source' in k.metadata || ingestOf(k.metadata).synthetic === true

export interface MergeSummary {
  added: string[]
  refreshed: string[]
  stale: string[]
  revived: string[]
  /** Detected type differs from the kept (possibly hand-edited) type. */
  typeConflicts: { id: string; kept: string; detected: string }[]
  diff: AalDiff
}

function uniqueId(base: string, taken: Set<string>): string {
  let id = base
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`
  taken.add(id)
  return id
}

function withoutStale(ingest: Ingest): Ingest {
  const { stale: _stale, ...rest } = ingest
  void _stale
  return rest
}

export async function mergeIngest(previous: AalDocument, fresh: AalDocument): Promise<{ doc: AalDocument; summary: MergeSummary }> {
  const commands: AalCommand[] = []
  const summary: Omit<MergeSummary, 'diff'> = { added: [], refreshed: [], stale: [], revived: [], typeConflicts: [] }

  const prevByKey = new Map<string, AalComponent>()
  for (const c of previous.components) {
    const key = keyOf(c)
    if (key) prevByKey.set(key, c)
  }
  const freshKeyById = new Map(fresh.components.map((c) => [c.id, keyOf(c)]))
  const takenIds = new Set(previous.components.map((c) => c.id))
  const takenNames = new Set(previous.components.map((c) => c.name))
  const idByKey = new Map<string, string>()
  const newIds: string[] = []

  // Components.
  const freshKeys = new Set<string>()
  for (const f of fresh.components) {
    const key = keyOf(f)
    if (!key) continue
    freshKeys.add(key)
    const existing = prevByKey.get(key)
    if (existing) {
      idByKey.set(key, existing.id)
      const prevIngest = ingestOf(existing.metadata)
      const freshIngest = ingestOf(f.metadata)
      const ingest: Ingest = { ...withoutStale(prevIngest), ...withoutStale(freshIngest) }
      if (f.type !== existing.type) {
        ingest.detectedType = f.type
        summary.typeConflicts.push({ id: existing.id, kept: existing.type, detected: f.type })
      } else delete ingest.detectedType
      commands.push({
        op: 'updateComponent',
        id: existing.id,
        patch: { metadata: { ingest, source: f.metadata.source ?? null, provider: f.metadata.provider ?? null, code: f.metadata.code ?? null, schedules: f.metadata.schedules ?? null, outside: f.metadata.outside ?? null } },
      })
      if (prevIngest.stale) summary.revived.push(existing.id)
      else summary.refreshed.push(existing.id)
    } else {
      const id = uniqueId(f.id, takenIds)
      let name = f.name
      for (let n = 2; takenNames.has(name); n++) name = `${f.name} ${n}`
      takenNames.add(name)
      idByKey.set(key, id)
      newIds.push(id)
      commands.push({ op: 'addComponent', component: { ...f, id, name } })
      summary.added.push(id)
    }
  }
  for (const [key, c] of prevByKey) {
    if (freshKeys.has(key) || ingestOf(c.metadata).synthetic) continue
    if (!ingestOf(c.metadata).stale) {
      commands.push({ op: 'updateComponent', id: c.id, patch: { metadata: { ingest: { ...ingestOf(c.metadata), stale: true } } } })
      summary.stale.push(c.id)
    }
  }

  // Connections, matched by their endpoints' keys.
  const prevKeyById = new Map(previous.components.map((c) => [c.id, keyOf(c)]))
  const pairKey = (fromKey: string | undefined, toKey: string | undefined) => (fromKey && toKey ? `${fromKey} > ${toKey}` : undefined)
  const prevConnections = new Map<string, AalConnection>()
  for (const k of previous.connections) {
    const pair = pairKey(prevKeyById.get(k.from), prevKeyById.get(k.to))
    if (pair) prevConnections.set(pair, k)
  }
  const takenConnectionIds = new Set(previous.connections.map((k) => k.id))
  const freshPairs = new Set<string>()
  for (const k of fresh.connections) {
    const fromKey = freshKeyById.get(k.from)
    const toKey = freshKeyById.get(k.to)
    const pair = pairKey(fromKey, toKey)
    if (!pair) continue
    freshPairs.add(pair)
    const existing = prevConnections.get(pair)
    if (existing) {
      if (!isIngested(existing)) continue // a connection you drew yourself: leave it alone
      const ingest = withoutStale(ingestOf(existing.metadata))
      commands.push({
        op: 'updateConnection',
        id: existing.id,
        patch: { metadata: { source: k.metadata.source ?? null, calls: k.metadata.calls ?? null, unreached: k.metadata.unreached ?? null, ingest: Object.keys(ingest).length ? { ...ingest, ...ingestOf(k.metadata) } : (k.metadata.ingest ?? null) } },
      })
      continue
    }
    const from = idByKey.get(fromKey!)
    const to = idByKey.get(toKey!)
    if (!from || !to) continue
    commands.push({ op: 'connect', connection: { ...k, id: uniqueId(`${from}-to-${to}`, takenConnectionIds), from, to } })
  }
  for (const [pair, k] of prevConnections) {
    if (freshPairs.has(pair) || !isIngested(k) || ingestOf(k.metadata).stale) continue
    commands.push({ op: 'updateConnection', id: k.id, patch: { metadata: { ingest: { ...ingestOf(k.metadata), stale: true } } } })
    summary.stale.push(k.id)
  }

  // A baseline scenario only if the previous document had none.
  if (previous.scenarios.length === 0) {
    for (const s of fresh.scenarios) {
      const entryKey = freshKeyById.get(s.workload?.entryComponentId ?? '')
      const entry = entryKey ? idByKey.get(entryKey) : undefined
      if (s.workload && entry) commands.push({ op: 'addScenario', scenario: { ...s, workload: { ...s.workload, entryComponentId: entry } } })
    }
  }

  const result = applyCommand(previous, { op: 'batch', commands })
  if (!result.ok) throw new IngestError('Merged architecture failed validation.', result.issues)
  const placed = await placeNewComponents(result.doc, newIds)
  const merged = withFlows(placed, fresh, (id) => idByKey.get(freshKeyById.get(id) ?? ''))
  return { doc: merged, summary: { ...summary, diff: diffDocuments(previous, merged) } }
}

/** API paths and the code map always come from the latest read of the code; only the ids are translated to the kept components. */
function withFlows(doc: AalDocument, fresh: AalDocument, translate: (id: string) => string | undefined): AalDocument {
  const { flows: _flows, codeMap: _codeMap, ...metadata } = doc.metadata
  void _flows
  void _codeMap
  const flows = readFlows(fresh).flatMap((flow) => {
    const entry = translate(flow.entry)
    if (!entry) return []
    const steps = flow.steps.flatMap((s) => {
      const from = translate(s.from)
      const to = translate(s.to)
      return from && to ? [{ ...s, from, to }] : []
    })
    const { handler, ...rest } = flow
    const component = handler && translate(handler.component)
    return [{ ...rest, entry, steps, ...(component ? { handler: { ...handler, component } } : {}) }]
  })
  const services = mapCodeComponents(readCodeMap(fresh), translate)
  return { ...doc, metadata: { ...metadata, ...(flows.length ? { flows } : {}), ...(services.length ? { codeMap: { version: CODE_MAP_VERSION, services } } : {}) } }
}

/** Keep every existing position; put new components in ELK order to the right of the diagram. */
async function placeNewComponents(doc: AalDocument, newIds: string[]): Promise<AalDocument> {
  if (newIds.length === 0) return doc
  const isNew = new Set(newIds)
  const existing = doc.components.filter((c) => !isNew.has(c.id))
  const layout = await computeLayout(doc)
  const newPositions = newIds.map((id) => layout[id]!).filter(Boolean)
  const minX = Math.min(...newPositions.map((p) => p.x))
  const minY = Math.min(...newPositions.map((p) => p.y))
  const right = existing.length ? Math.max(...existing.map((c) => c.position.x)) + 320 : 0
  const top = existing.length ? Math.min(...existing.map((c) => c.position.y)) : 0
  return {
    ...doc,
    components: doc.components.map((c) =>
      isNew.has(c.id) && layout[c.id] ? { ...c, position: { x: right + layout[c.id]!.x - minX, y: top + layout[c.id]!.y - minY } } : c,
    ),
  }
}
