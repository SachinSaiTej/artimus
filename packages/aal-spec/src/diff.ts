/**
 * Structured diff between two AAL documents (the version/diff
 * interface): powers version compare today and "show me what the AI / ingestion
 * changed" later.
 *
 *   diffDocuments(before, after, { includeLayout? }) → AalDiff
 *
 * - Entities are matched by **id** (the same identity commands and provenance use).
 * - Changes are reported as leaf field paths with before/after values. Arrays
 *   (e.g. a group's componentIds, a scenario's faults) are compared as one value.
 * - Position-only changes are ignored unless `includeLayout` is set, so "what
 *   changed" stays meaningful after someone drags boxes around.
 * - Pure and deterministic; ordering follows `after` for added/changed and
 *   `before` for removed.
 */
import type { AalDocument } from './types'

export type DiffEntityKind = 'document' | 'system' | 'component' | 'connection' | 'group' | 'scenario' | 'requestType'

export interface DiffEntityRef {
  kind: DiffEntityKind
  id: string
  /** Display name when the entity has one. */
  name?: string
}

export interface FieldChange {
  /** Dotted path relative to the entity, e.g. `config.capacityRps`. */
  path: string
  /** `undefined` when the field was added. */
  before: unknown
  /** `undefined` when the field was removed. */
  after: unknown
}

export interface DiffEntityChange extends DiffEntityRef {
  fieldPaths: FieldChange[]
}

export interface AalDiff {
  added: DiffEntityRef[]
  removed: DiffEntityRef[]
  changed: DiffEntityChange[]
  /** True when nothing (within the chosen options) differs. */
  isEmpty: boolean
}

export interface DiffOptions {
  /** Report `position` changes, and the size of regions and zones. Default false. */
  includeLayout?: boolean
}

type Entity = { id: string; name?: string } & Record<string, unknown>

const COLLECTIONS = [
  ['components', 'component'],
  ['connections', 'connection'],
  ['groups', 'group'],
  ['scenarios', 'scenario'],
  ['requestTypes', 'requestType'],
] as const

export function diffDocuments(before: AalDocument, after: AalDocument, options: DiffOptions = {}): AalDiff {
  const added: DiffEntityRef[] = []
  const removed: DiffEntityRef[] = []
  const changed: DiffEntityChange[] = []

  const docFields = fieldChanges(
    { aalVersion: before.aalVersion, metadata: before.metadata, ...(before.network ? { network: before.network } : {}), ...(before.cloud ? { cloud: before.cloud } : {}) },
    { aalVersion: after.aalVersion, metadata: after.metadata, ...(after.network ? { network: after.network } : {}), ...(after.cloud ? { cloud: after.cloud } : {}) },
  )
  if (docFields.length) changed.push({ kind: 'document', id: '$document', fieldPaths: docFields })

  const systemFields = fieldChanges(before.system, after.system)
  if (systemFields.length) {
    changed.push({ kind: 'system', id: after.system.id, name: after.system.name, fieldPaths: systemFields })
  }

  for (const [key, kind] of COLLECTIONS) {
    const beforeItems = (before[key] ?? []) as unknown as Entity[]
    const afterItems = (after[key] ?? []) as unknown as Entity[]
    const beforeById = new Map(beforeItems.map((e) => [e.id, e]))
    const afterIds = new Set(afterItems.map((e) => e.id))

    for (const entity of afterItems) {
      const previous = beforeById.get(entity.id)
      if (!previous) {
        added.push(ref(kind, entity))
        continue
      }
      const ignore = options.includeLayout ? [] : kind === 'component' ? ['position'] : kind === 'group' ? ['position', 'size'] : []
      const fields = fieldChanges(previous, entity, ignore)
      if (fields.length) changed.push({ ...ref(kind, entity), fieldPaths: fields })
    }
    for (const entity of beforeItems) {
      if (!afterIds.has(entity.id)) removed.push(ref(kind, entity))
    }
  }

  return { added, removed, changed, isEmpty: !added.length && !removed.length && !changed.length }
}

/** Ids of components added / changed — convenient for canvas highlighting. */
export function componentChangeSets(diff: AalDiff): { added: Set<string>; changed: Set<string> } {
  const pick = (items: DiffEntityRef[]) =>
    new Set(items.filter((e) => e.kind === 'component').map((e) => e.id))
  return { added: pick(diff.added), changed: pick(diff.changed) }
}

function ref(kind: DiffEntityKind, entity: Entity): DiffEntityRef {
  return typeof entity.name === 'string' ? { kind, id: entity.id, name: entity.name } : { kind, id: entity.id }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Leaf-level differences between two values; objects recurse, everything else compares by value. */
function fieldChanges(before: unknown, after: unknown, ignoreTopLevel: string[] = [], prefix = ''): FieldChange[] {
  if (isPlainObject(before) && isPlainObject(after)) {
    const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort()
    return keys.flatMap((key) => {
      if (!prefix && ignoreTopLevel.includes(key)) return []
      return fieldChanges(before[key], after[key], [], prefix ? `${prefix}.${key}` : key)
    })
  }
  if (deepEqual(before, after)) return []
  return [{ path: prefix || '(value)', before, after }]
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, i) => deepEqual(item, b[i]))
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)])
    for (const key of keys) if (!deepEqual(a[key], b[key])) return false
    return true
  }
  return false
}
