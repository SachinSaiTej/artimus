/**
 * The architecture command interface: the ONE validated path
 * through which documents change — editor, ingestion, and AI all use it.
 *
 *   applyCommand(doc, command) → { ok, doc, issues }
 *
 * Contract:
 * - Pure and deterministic. Never mutates the input document; callers supply
 *   every new id, so the same command on the same document gives the same result.
 * - Commands are plain JSON-friendly data (a discriminated union on `op`), so
 *   they can be logged, replayed, diffed, or emitted by a model as a tool call.
 * - Rejection is all-or-nothing: on failure the ORIGINAL document is returned
 *   along with the issues explaining why.
 * - A command is rejected when it references an entity that does not exist, or
 *   when it INTRODUCES an error (structural or semantic) that the document did
 *   not already have. Pre-existing errors never block unrelated edits, and
 *   warnings never block anything.
 * - `batch` applies its commands in order and checks only the final document,
 *   so intermediate states may be inconsistent (e.g. connect before add).
 *
 * In config/metadata patches, a key whose value is `undefined` or `null` is
 * deleted; any other value replaces it.
 */
import { duplicateComponent } from './builders'
import { checkAalDocument } from './check'
import type { ConnectionType } from './catalogue'
import type {
  AalComponent,
  AalConnection,
  AalDocument,
  AalFault,
  AalGroup,
  AalNetwork,
  AalRequestType,
  AalScenario,
  AalWorkload,
  Cloud,
  Position,
  Size,
} from './types'
import type { ValidationIssue } from './validate'

export type RecordPatch = Record<string, unknown>

export interface ComponentPatch {
  name?: string
  type?: string
  /** `null` goes back to "not decided". */
  product?: string | null
  config?: RecordPatch
  metadata?: RecordPatch
}

export interface ConnectionPatch {
  type?: ConnectionType
  /** `null` removes the protocol. */
  protocol?: string | null
  config?: RecordPatch
  metadata?: RecordPatch
}

export interface ScenarioPatch {
  name?: string
  /** `null` removes the field. */
  workload?: AalWorkload | null
  durationSeconds?: number | null
  seed?: number | null
  faults?: AalFault[]
  overrides?: RecordPatch
  metadata?: RecordPatch
}

export interface GroupPatch {
  name?: string
  /** `null` takes a zone out of its region. */
  parentId?: string | null
  /** `null`: the same as the design. */
  cloud?: Cloud | null
  position?: Position
  size?: Size
  metadata?: RecordPatch
}

export interface SystemPatch {
  name?: string
  /** `null` removes the description. */
  description?: string | null
}

export type AalCommand =
  | { op: 'addComponent'; component: AalComponent }
  | { op: 'updateComponent'; id: string; patch: ComponentPatch }
  | { op: 'moveComponent'; id: string; position: Position }
  /** Also removes the component's connections (from request types too) and group memberships. */
  | { op: 'removeComponent'; id: string }
  /** Copies (no connections) with unique names, offset by DUPLICATE_OFFSET. */
  | { op: 'duplicateComponents'; items: { sourceId: string; newId: string }[] }
  | { op: 'connect'; connection: AalConnection }
  | { op: 'updateConnection'; id: string; patch: ConnectionPatch }
  | { op: 'disconnect'; id: string }
  | { op: 'addScenario'; scenario: AalScenario }
  | { op: 'updateScenario'; id: string; patch: ScenarioPatch }
  | { op: 'removeScenario'; id: string }
  | { op: 'addGroup'; group: AalGroup }
  | { op: 'updateGroup'; id: string; patch: GroupPatch }
  /** What is inside stays; the zones of a region stand on their own then, and standby copies there are gone. */
  | { op: 'removeGroup'; id: string }
  /** Puts a component into exactly these regions and zones. Logical groups are left alone. */
  | { op: 'placeComponent'; id: string; groupIds: string[] }
  /** `null` goes back to the defaults. */
  | { op: 'setNetwork'; network: AalNetwork | null }
  /** `null` goes back to "not decided". */
  | { op: 'setCloud'; cloud: Cloud | null }
  /** Replaces the whole list; an empty one removes it. */
  | { op: 'setRequestTypes'; requestTypes: AalRequestType[] }
  | { op: 'updateSystem'; patch: SystemPatch }
  /** Notes on the whole design, such as dismissed design checks. */
  | { op: 'updateMetadata'; patch: RecordPatch }
  /** Everything at once, for a design edited as text. Parse it first: this only checks what every command checks. */
  | { op: 'replaceDocument'; document: AalDocument }
  | { op: 'batch'; commands: AalCommand[] }

export type AalCommandOp = AalCommand['op']

export type CommandResult =
  /** `issues`: the full check of the new document (warnings + any pre-existing errors). */
  | { ok: true; doc: AalDocument; issues: ValidationIssue[] }
  /** `doc` is the unchanged input; `issues` are the errors that caused rejection. */
  | { ok: false; doc: AalDocument; issues: ValidationIssue[] }

export function applyCommand(doc: AalDocument, command: AalCommand): CommandResult {
  let next: AalDocument
  try {
    next = reduce(doc, command)
  } catch (error) {
    if (error instanceof CommandRejection) return { ok: false, doc, issues: [error.issue] }
    throw error
  }

  const before = new Set(checkAalDocument(doc).filter(isError).map(issueKey))
  const after = checkAalDocument(next)
  const introduced = after.filter((issue) => isError(issue) && !before.has(issueKey(issue)))
  if (introduced.length > 0) return { ok: false, doc, issues: introduced }
  return { ok: true, doc: next, issues: after }
}

/* ------------------------------------------------------------------------- */

class CommandRejection extends Error {
  readonly issue: ValidationIssue
  constructor(issue: ValidationIssue) {
    super(issue.message)
    this.issue = issue
  }
}

function unknownEntity(kind: string, id: string): never {
  throw new CommandRejection({
    severity: 'error',
    code: 'COMMAND_UNKNOWN_ENTITY',
    message: `No ${kind} with id "${id}".`,
    entityIds: [id],
  })
}

const isError = (issue: ValidationIssue) => issue.severity === 'error'
const issueKey = (issue: ValidationIssue) =>
  `${issue.code}|${[...issue.entityIds].sort().join(',')}|${issue.message}`

function patchRecord(base: Record<string, unknown>, patch: RecordPatch | undefined) {
  if (!patch) return base
  const next = { ...base }
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined || value === null) delete next[key]
    else next[key] = value
  }
  return next
}

function replaceById<T extends { id: string }>(
  items: T[],
  id: string,
  kind: string,
  update: (item: T) => T,
): T[] {
  const index = items.findIndex((item) => item.id === id)
  if (index === -1) unknownEntity(kind, id)
  return items.map((item, i) => (i === index ? update(item) : item))
}

function requireExists(items: { id: string }[], id: string, kind: string) {
  if (!items.some((item) => item.id === id)) unknownEntity(kind, id)
}

/** Request types without the connections that are gone. */
function keptPaths(doc: AalDocument, connections: AalConnection[]): Pick<AalDocument, 'requestTypes'> {
  if (!doc.requestTypes) return {}
  const left = new Set(connections.map((k) => k.id))
  return { requestTypes: doc.requestTypes.map((t) => (t.connectionIds.every((id) => left.has(id)) ? t : { ...t, connectionIds: t.connectionIds.filter((id) => left.has(id)) })) }
}

function reduce(doc: AalDocument, command: AalCommand): AalDocument {
  switch (command.op) {
    case 'addComponent':
      return { ...doc, components: [...doc.components, command.component] }

    case 'updateComponent': {
      const { patch } = command
      return {
        ...doc,
        components: replaceById(doc.components, command.id, 'component', (c) => {
          const next: AalComponent = {
            ...c,
            ...(patch.name !== undefined && { name: patch.name }),
            ...(patch.type !== undefined && { type: patch.type }),
            config: patchRecord(c.config, patch.config),
            metadata: patchRecord(c.metadata, patch.metadata),
          }
          if (patch.product === null) delete next.product
          else if (patch.product !== undefined) next.product = patch.product
          return next
        }),
      }
    }

    case 'moveComponent':
      return {
        ...doc,
        components: replaceById(doc.components, command.id, 'component', (c) => ({
          ...c,
          position: { x: command.position.x, y: command.position.y },
        })),
      }

    case 'removeComponent': {
      const { id } = command
      requireExists(doc.components, id, 'component')
      const connections = doc.connections.filter((k) => k.from !== id && k.to !== id)
      return {
        ...doc,
        ...keptPaths(doc, connections),
        components: doc.components.filter((c) => c.id !== id),
        connections,
        groups: doc.groups.map((g) =>
          g.componentIds.includes(id)
            ? { ...g, componentIds: g.componentIds.filter((cid) => cid !== id) }
            : g,
        ),
      }
    }

    case 'duplicateComponents': {
      const taken = new Set(doc.components.map((c) => c.name))
      const copies = command.items.map(({ sourceId, newId }) => {
        const source = doc.components.find((c) => c.id === sourceId)
        if (!source) unknownEntity('component', sourceId)
        const copy = duplicateComponent(source, newId, taken)
        taken.add(copy.name)
        return copy
      })
      const copiesOf = (ids: string[]) => command.items.filter((i) => ids.includes(i.sourceId)).map((i) => i.newId)
      return {
        ...doc,
        components: [...doc.components, ...copies],
        // A copy stands next to its original, so it is in the same region or zone.
        groups: doc.groups.map((g) => (g.kind && copiesOf(g.componentIds).length > 0 ? { ...g, componentIds: [...g.componentIds, ...copiesOf(g.componentIds)] } : g)),
      }
    }

    case 'connect':
      return { ...doc, connections: [...doc.connections, command.connection] }

    case 'updateConnection': {
      const { patch } = command
      return {
        ...doc,
        connections: replaceById(doc.connections, command.id, 'connection', (k) => {
          const next: AalConnection = {
            ...k,
            ...(patch.type !== undefined && { type: patch.type }),
            config: patchRecord(k.config, patch.config),
            metadata: patchRecord(k.metadata, patch.metadata),
          }
          if (patch.protocol === null) delete next.protocol
          else if (patch.protocol !== undefined) next.protocol = patch.protocol
          return next
        }),
      }
    }

    case 'disconnect': {
      requireExists(doc.connections, command.id, 'connection')
      const connections = doc.connections.filter((k) => k.id !== command.id)
      return { ...doc, ...keptPaths(doc, connections), connections }
    }

    case 'addScenario':
      return { ...doc, scenarios: [...doc.scenarios, command.scenario] }

    case 'updateScenario': {
      const { patch } = command
      return {
        ...doc,
        scenarios: replaceById(doc.scenarios, command.id, 'scenario', (s) => {
          const next: AalScenario = {
            ...s,
            ...(patch.name !== undefined && { name: patch.name }),
            ...(patch.faults !== undefined && { faults: patch.faults.map((f) => ({ ...f })) }),
            overrides: patchRecord(s.overrides, patch.overrides),
            metadata: patchRecord(s.metadata, patch.metadata),
          }
          for (const key of ['workload', 'durationSeconds', 'seed'] as const) {
            const value = patch[key]
            if (value === null) delete next[key]
            else if (value !== undefined) Object.assign(next, { [key]: value })
          }
          return next
        }),
      }
    }

    case 'removeScenario':
      requireExists(doc.scenarios, command.id, 'scenario')
      return { ...doc, scenarios: doc.scenarios.filter((s) => s.id !== command.id) }

    case 'addGroup':
      return { ...doc, groups: [...doc.groups, command.group] }

    case 'updateGroup': {
      const { patch } = command
      return {
        ...doc,
        groups: replaceById(doc.groups, command.id, 'group', (g) => {
          const next: AalGroup = {
            ...g,
            ...(patch.name !== undefined && { name: patch.name }),
            ...(patch.position && { position: { ...patch.position } }),
            ...(patch.size && { size: { ...patch.size } }),
            metadata: patchRecord(g.metadata, patch.metadata),
          }
          if (patch.parentId === null) delete next.parentId
          else if (patch.parentId !== undefined) next.parentId = patch.parentId
          if (patch.cloud === null) delete next.cloud
          else if (patch.cloud !== undefined) next.cloud = patch.cloud
          return next
        }),
      }
    }

    case 'removeGroup': {
      requireExists(doc.groups, command.id, 'group')
      return {
        ...doc,
        components: doc.components.map((c) => (c.config.standby?.regionId === command.id ? { ...c, config: patchRecord(c.config, { standby: null }) } : c)),
        groups: doc.groups.flatMap((g) => {
          if (g.id === command.id) return []
          if (g.parentId !== command.id) return [g]
          const { parentId: _parentId, ...alone } = g
          void _parentId
          return [alone]
        }),
      }
    }

    case 'placeComponent': {
      const { id, groupIds } = command
      requireExists(doc.components, id, 'component')
      for (const groupId of groupIds) requireExists(doc.groups.filter((g) => g.kind), groupId, 'region or zone')
      return {
        ...doc,
        groups: doc.groups.map((g) => {
          const wanted = groupIds.includes(g.id)
          if (!g.kind || g.componentIds.includes(id) === wanted) return g
          return { ...g, componentIds: wanted ? [...g.componentIds, id] : g.componentIds.filter((c) => c !== id) }
        }),
      }
    }

    case 'setNetwork': {
      const { network: _previous, ...rest } = doc
      void _previous
      return command.network ? { ...rest, network: command.network } : rest
    }

    case 'setCloud': {
      const { cloud: _previous, ...rest } = doc
      void _previous
      return command.cloud ? { ...rest, cloud: command.cloud } : rest
    }

    case 'setRequestTypes': {
      const { requestTypes: _previous, ...rest } = doc
      void _previous
      return command.requestTypes.length > 0 ? { ...rest, requestTypes: command.requestTypes } : rest
    }

    case 'updateSystem': {
      const { patch } = command
      const system = { ...doc.system, ...(patch.name !== undefined && { name: patch.name }) }
      if (patch.description === null) delete system.description
      else if (patch.description !== undefined) system.description = patch.description
      return { ...doc, system }
    }

    case 'updateMetadata':
      return { ...doc, metadata: patchRecord(doc.metadata, command.patch) }

    case 'replaceDocument':
      return command.document

    case 'batch':
      return command.commands.reduce(reduce, doc)
  }
}
