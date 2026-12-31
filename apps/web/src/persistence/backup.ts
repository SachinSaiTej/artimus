/**
 * Backup file: everything in this browser and the account as one JSON file, and the way
 * back. The file is untrusted input, so all of it is checked before anything is
 * written. Restoring only ever adds: it never replaces or deletes existing work.
 */
import { z } from 'zod'
import { aalDocumentSchema, isSupportedAalVersion } from '@artimus/aal-spec'
import { ARCHITECTURE_PREFIX, PROJECT_PREFIX, RUN_PREFIX, VERSION_PREFIX, newId, nowIso } from './ids'
import { remapView } from './project-view-settings'
import type { Architecture, Project, Workspace } from './repository'

const FORMAT = 'artimus-backup'
const FORMAT_VERSION = 1

const id = z.string().min(1)
const date = z.iso.datetime()
const point = z.object({ x: z.number(), y: z.number() })

const viewSchema = z.object({
  positions: z.record(z.string(), point).optional(),
  selectionPositions: z.record(z.string(), point).optional(),
  links: z.record(z.string(), z.string()).optional(),
  hidden: z.array(z.string()).optional(),
  expanded: z.array(z.string()).optional(),
  neighbours: z.boolean().optional(),
})

const faultWindow = { targetId: id, startSeconds: z.number().nonnegative().optional(), durationSeconds: z.number().positive().optional() }
const faultSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('component_outage'), ...faultWindow }),
  z.object({ kind: z.literal('connection_outage'), ...faultWindow }),
  z.object({ kind: z.literal('zone_outage'), ...faultWindow }),
  z.object({ kind: z.literal('region_outage'), ...faultWindow }),
  z.object({ kind: z.literal('capacity_degradation'), remainingFraction: z.number(), ...faultWindow }),
  z.object({ kind: z.literal('latency_increase'), addMs: z.number().optional(), factor: z.number().optional(), ...faultWindow }),
])

/**
 * The structure of a design must be right. Mistakes in its content (say, a
 * connection to a missing component) are kept: the editor shows them, and a
 * backup has to give back what was there.
 */
const aalSchema = aalDocumentSchema.refine((doc) => isSupportedAalVersion(doc.aalVersion), 'unsupported AAL version')

const workspaceSchema = z.object({
  projects: z.array(z.object({ id, name: z.string(), archived: z.boolean(), place: z.enum(['browser', 'account']).optional(), view: viewSchema.optional(), createdAt: date, updatedAt: date })),
  architectures: z.array(z.object({ id, projectId: id, name: z.string(), aal: aalSchema, createdAt: date, updatedAt: date })),
  versions: z.array(z.object({ id, architectureId: id, label: z.string(), aal: aalSchema, createdAt: date })),
  simulationRuns: z.array(
    z.object({
      id,
      architectureId: id,
      label: z.string(),
      config: z.object({ entryComponentId: z.string(), arrivalRatePerSec: z.number(), faults: z.array(faultSchema) }),
      summary: z.object({
        entryComponentId: z.string(),
        entryRateRps: z.number(),
        throughputRps: z.number(),
        endToEndLatencyMs: z.number().nullable(),
        saturated: z.boolean(),
        bottleneckIds: z.array(z.string()),
        outage: z.object({ failedShare: z.number(), causeIds: z.array(z.string()) }).optional(),
      }),
      createdAt: date,
    }),
  ),
})

const headerSchema = z.object({ format: z.literal(FORMAT), version: z.number().int().positive(), createdAt: date })

export interface Backup {
  createdAt: string
  workspace: Workspace
}

/** `more`: for people to read. Restoring ignores it. */
export function writeBackup(workspace: Workspace, createdAt = nowIso(), more: Record<string, unknown> = {}): string {
  return JSON.stringify({ ...more, format: FORMAT, version: FORMAT_VERSION, createdAt, ...withoutOrphans(workspace) })
}

export function backupFileName(createdAt = new Date(), what = 'backup'): string {
  const two = (n: number) => String(n).padStart(2, '0')
  return `artimus-${what}-${createdAt.getFullYear()}-${two(createdAt.getMonth() + 1)}-${two(createdAt.getDate())}.json`
}

export type BackupReadResult = { ok: true; backup: Backup } | { ok: false; error: string }

export function readBackup(text: string): BackupReadResult {
  const fail = (error: string): BackupReadResult => ({ ok: false, error })
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    return fail('The file is not valid JSON. It may be cut off.')
  }
  const header = headerSchema.safeParse(json)
  if (!header.success) return fail('This is not an Artimus backup. To add a single design, use Import JSON.')
  if (header.data.version > FORMAT_VERSION) return fail('This backup was made by a newer version of Artimus. Update Artimus first.')

  const parsed = workspaceSchema.safeParse(json)
  if (!parsed.success) return fail(`The backup is damaged: ${describe(parsed.error.issues)}`)
  // Zod output carries defaults applied; the public contract is Workspace.
  const workspace = parsed.data as Workspace
  const broken = findBrokenReference(workspace)
  if (broken) return fail(`The backup is damaged: ${broken}`)
  return { ok: true, backup: { createdAt: header.data.createdAt, workspace } }
}

function describe(issues: z.core.$ZodIssue[]): string {
  const shown = issues.slice(0, 3).map((i) => `${i.path.join('.')}: ${i.message}`)
  return shown.join('; ') + (issues.length > shown.length ? `; and ${issues.length - shown.length} more` : '')
}

function findBrokenReference({ projects, architectures, versions, simulationRuns }: Workspace): string | null {
  for (const [name, items] of Object.entries({ projects, architectures, versions, simulationRuns })) {
    if (new Set(items.map((i) => i.id)).size !== items.length) return `${name} has the same id twice`
  }
  const projectIds = new Set(projects.map((p) => p.id))
  const architectureIds = new Set(architectures.map((a) => a.id))
  const lostDesign = architectures.find((a) => !projectIds.has(a.projectId))
  if (lostDesign) return `"${lostDesign.name}" belongs to no project`
  const lostChild = [...versions, ...simulationRuns].find((c) => !architectureIds.has(c.architectureId))
  return lostChild ? `"${lostChild.label}" belongs to no design` : null
}

/** A snapshot or run can outlive its design when two tabs are open. Nothing can show it. */
function withoutOrphans(workspace: Workspace): Workspace {
  const projectIds = new Set(workspace.projects.map((p) => p.id))
  return pickProjects(workspace, projectIds)
}

export function pickProjects({ projects, architectures, versions, simulationRuns }: Workspace, projectIds: ReadonlySet<string>): Workspace {
  const kept = architectures.filter((a) => projectIds.has(a.projectId))
  const architectureIds = new Set(kept.map((a) => a.id))
  return {
    projects: projects.filter((p) => projectIds.has(p.id)),
    architectures: kept,
    versions: versions.filter((v) => architectureIds.has(v.architectureId)),
    simulationRuns: simulationRuns.filter((r) => architectureIds.has(r.architectureId)),
  }
}

export interface RestorePlan {
  /** Not here: come back as they were. */
  missing: Project[]
  /** Here, with other content than in the backup: can only be added as copies. */
  different: Project[]
  /** Here, and the same: nothing to do. */
  same: Project[]
}

export function planRestore(current: Workspace, backup: Workspace): RestorePlan {
  const plan: RestorePlan = { missing: [], different: [], same: [] }
  // A design can only have moved between projects in a hand-made file; its id is still taken.
  const taken = new Set([...current.architectures, ...current.versions, ...current.simulationRuns].map((e) => e.id))
  for (const project of backup.projects) {
    const only = new Set([project.id])
    const theirs = pickProjects(backup, only)
    if (current.projects.some((p) => p.id === project.id)) {
      const same = fingerprint(pickProjects(current, only)) === fingerprint(theirs)
      plan[same ? 'same' : 'different'].push(project)
    } else {
      const clash = [...theirs.architectures, ...theirs.versions, ...theirs.simulationRuns].some((e) => taken.has(e.id))
      plan[clash ? 'different' : 'missing'].push(project)
    }
  }
  return plan
}

/** Every edit moves `updatedAt`, except the arrangement of the project view. */
function fingerprint({ projects, architectures, versions, simulationRuns }: Workspace): string {
  return JSON.stringify([
    projects.map((p) => [p.id, p.updatedAt, sorted(p.view ?? {})]),
    architectures.map((a) => `${a.id}|${a.updatedAt}`).sort(),
    [...versions, ...simulationRuns].map((e) => e.id).sort(),
  ])
}

function sorted(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sorted)
  if (!value || typeof value !== 'object') return value
  return Object.entries(value)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([k, v]) => [k, sorted(v)])
}

/** What to add for a plan. Copies get new ids, so the originals stay as they are. */
export function workspaceToAdd(backup: Workspace, plan: RestorePlan, includeCopies: boolean): Workspace {
  const pick = (projects: Project[]) => pickProjects(backup, new Set(projects.map((p) => p.id)))
  const back = join(
    pick(plan.missing.filter((p) => p.place !== 'account')),
    // It comes back into this browser. Under its old id, the one in the account could not be told apart from it.
    asCopies(pick(plan.missing.filter((p) => p.place === 'account'))),
  )
  return includeCopies ? join(back, asCopies(pick(plan.different), (name) => `${name} (from backup)`)) : back
}

function join(back: Workspace, copies: Workspace): Workspace {
  return {
    projects: [...back.projects, ...copies.projects],
    architectures: [...back.architectures, ...copies.architectures],
    versions: [...back.versions, ...copies.versions],
    simulationRuns: [...back.simulationRuns, ...copies.simulationRuns],
  }
}

/** The same projects under new ids. */
export function asCopies(workspace: Workspace, rename = (name: string) => name): Workspace {
  const projectIds = new Map(workspace.projects.map((p) => [p.id, newId(PROJECT_PREFIX)]))
  const architectureIds = new Map(workspace.architectures.map((a) => [a.id, newId(ARCHITECTURE_PREFIX)]))
  return {
    projects: workspace.projects.map((p) => ({
      ...p,
      id: projectIds.get(p.id)!,
      name: rename(p.name),
      ...(p.view ? { view: remapView(p.view, architectureIds) } : {}),
    })),
    architectures: workspace.architectures.map((a): Architecture => ({ ...a, id: architectureIds.get(a.id)!, projectId: projectIds.get(a.projectId)! })),
    versions: workspace.versions.map((v) => ({ ...v, id: newId(VERSION_PREFIX), architectureId: architectureIds.get(v.architectureId)! })),
    simulationRuns: workspace.simulationRuns.map((r) => ({ ...r, id: newId(RUN_PREFIX), architectureId: architectureIds.get(r.architectureId)! })),
  }
}
