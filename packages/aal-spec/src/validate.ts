/**
 * Semantic validation over a structurally-valid AAL document. Returns structured
 * issues (severity + stable code + message + affected entity ids) — the contract
 * the editor surfaces and the future AI explanation interface will consume.
 *
 * Errors block (model is incoherent); warnings inform without blocking creative
 * designs.
 */
import type { AalDocument } from './types'
import { SUPPORTED_AAL_VERSIONS, isSupportedAalVersion } from './version'
import { isKnownComponentType } from './catalogue'
import { placements, placesOf, regionOf } from './places'

export type IssueSeverity = 'error' | 'warning'

export interface ValidationIssue {
  severity: IssueSeverity
  /** Stable, machine-readable code. */
  code: string
  message: string
  /** Ids of components/connections/etc. the issue concerns. */
  entityIds: string[]
}

export function validateAalDocument(doc: AalDocument): ValidationIssue[] {
  const issues: ValidationIssue[] = []

  if (!isSupportedAalVersion(doc.aalVersion)) {
    issues.push({
      severity: 'error',
      code: 'AAL_UNSUPPORTED_VERSION',
      message: `Unsupported aalVersion "${doc.aalVersion}". Supported: ${SUPPORTED_AAL_VERSIONS.join(', ')}.`,
      entityIds: [],
    })
  }

  // Unique component ids.
  const componentIds = new Set<string>()
  const dupComponents = new Set<string>()
  for (const c of doc.components) {
    if (componentIds.has(c.id)) dupComponents.add(c.id)
    componentIds.add(c.id)
  }
  for (const id of dupComponents) {
    issues.push({
      severity: 'error',
      code: 'DUPLICATE_COMPONENT_ID',
      message: `Duplicate component id "${id}".`,
      entityIds: [id],
    })
  }

  // Unique connection ids.
  const connectionIds = new Set<string>()
  const dupConnections = new Set<string>()
  for (const k of doc.connections) {
    if (connectionIds.has(k.id)) dupConnections.add(k.id)
    connectionIds.add(k.id)
  }
  for (const id of dupConnections) {
    issues.push({
      severity: 'error',
      code: 'DUPLICATE_CONNECTION_ID',
      message: `Duplicate connection id "${id}".`,
      entityIds: [id],
    })
  }

  // Unknown component types degrade (warning, not error).
  for (const c of doc.components) {
    if (!isKnownComponentType(c.type)) {
      issues.push({
        severity: 'warning',
        code: 'UNKNOWN_COMPONENT_TYPE',
        message: `Unknown component type "${c.type}" on "${c.id}"; it will render as a neutral fallback.`,
        entityIds: [c.id],
      })
    }
  }

  // Dangling connection endpoints (referential integrity → error).
  for (const k of doc.connections) {
    if (!componentIds.has(k.from)) {
      issues.push({
        severity: 'error',
        code: 'DANGLING_CONNECTION_SOURCE',
        message: `Connection "${k.id}" references missing source component "${k.from}".`,
        entityIds: [k.id, k.from],
      })
    }
    if (!componentIds.has(k.to)) {
      issues.push({
        severity: 'error',
        code: 'DANGLING_CONNECTION_TARGET',
        message: `Connection "${k.id}" references missing target component "${k.to}".`,
        entityIds: [k.id, k.to],
      })
    }
  }

  // Group members must exist (warning — a stale reference shouldn't block editing).
  for (const g of doc.groups) {
    for (const cid of g.componentIds) {
      if (!componentIds.has(cid)) {
        issues.push({
          severity: 'warning',
          code: 'DANGLING_GROUP_MEMBER',
          message: `Group "${g.id}" references missing component "${cid}".`,
          entityIds: [g.id, cid],
        })
      }
    }
  }

  // Regions and zones are referred to by id, by zones and by failures.
  const places = placesOf(doc)
  const placeIds = new Set<string>()
  for (const p of places) {
    if (placeIds.has(p.id) || componentIds.has(p.id)) {
      issues.push({ severity: 'error', code: 'DUPLICATE_PLACE_ID', message: `The id "${p.id}" of ${p.kind} "${p.name}" is already used.`, entityIds: [p.id] })
    }
    placeIds.add(p.id)
    if (p.parentId !== undefined && (p.kind !== 'zone' || !places.some((r) => r.id === p.parentId && r.kind === 'region'))) {
      issues.push({ severity: 'warning', code: 'PLACE_BAD_PARENT', message: `"${p.name}" is not in a region: "${p.parentId}" ${p.kind === 'zone' ? 'is not one' : 'is ignored, because only zones can be inside a region'}.`, entityIds: [p.id] })
    }
  }
  const nameOf = new Map(doc.components.map((c) => [c.id, c]))
  const where = placements(doc)
  for (const [id, list] of where) {
    const component = nameOf.get(id)
    if (!component || list.length < 2) continue
    const copies = component.config.autoscaling?.minReplicas ?? component.config.replicas ?? 1
    if (copies < list.length) {
      issues.push({
        severity: 'warning',
        code: 'FEWER_COPIES_THAN_PLACES',
        message: `"${component.name}" is in ${list.length} places but has ${copies === 1 ? 'only 1 copy' : `only ${copies} copies`}, so some of them have none.`,
        entityIds: [id],
      })
    }
  }

  for (const c of doc.components) {
    const target = c.config.standby?.regionId
    if (target === undefined) continue
    const region = places.find((p) => p.id === target && p.kind === 'region')
    const own = (where.get(c.id) ?? []).map((p) => regionOf(p, places))
    if (region && own.length > 0 && !own.includes(target)) continue
    issues.push({
      severity: 'warning',
      code: 'STANDBY_BAD_REGION',
      message: `The standby copy of "${c.name}" does nothing: ${!region ? `"${target}" is not a region` : own.length === 0 ? `"${c.name}" is not in a region itself` : `"${c.name}" already runs in "${region.name}"`}.`,
      entityIds: [c.id],
    })
  }

  // Isolated components (only meaningful once connections exist).
  if (doc.connections.length > 0) {
    const touched = new Set<string>()
    for (const k of doc.connections) {
      touched.add(k.from)
      touched.add(k.to)
    }
    for (const c of doc.components) {
      if (!touched.has(c.id)) {
        issues.push({
          severity: 'warning',
          code: 'ISOLATED_COMPONENT',
          message: `Component "${c.id}" is not connected to anything.`,
          entityIds: [c.id],
        })
      }
    }
  }

  // Re-ingest marked these as no longer found in the source (never auto-deleted).
  const isStale = (metadata: Record<string, unknown>) => {
    const ingest = metadata.ingest
    return typeof ingest === 'object' && ingest !== null && (ingest as { stale?: unknown }).stale === true
  }
  for (const c of doc.components) {
    if (isStale(c.metadata)) {
      issues.push({
        severity: 'warning',
        code: 'INGEST_STALE',
        message: `Component "${c.name}" (${c.id}) was not found in the source on the last ingest; delete it if it is gone.`,
        entityIds: [c.id],
      })
    }
  }
  for (const k of doc.connections) {
    if (isStale(k.metadata)) {
      issues.push({
        severity: 'warning',
        code: 'INGEST_STALE',
        message: `Connection ${k.from} → ${k.to} (${k.id}) was not found in the source on the last ingest; delete it if it is gone.`,
        entityIds: [k.id],
      })
    }
  }

  // Scenario workload entry must be a real component.
  for (const s of doc.scenarios) {
    if (s.workload && !componentIds.has(s.workload.entryComponentId)) {
      issues.push({
        severity: 'error',
        code: 'SCENARIO_BAD_ENTRY',
        message: `Scenario "${s.name}" (${s.id}) enters traffic at component "${s.workload.entryComponentId}", which does not exist.`,
        entityIds: [s.id, s.workload.entryComponentId],
      })
    }
  }

  // Request types: ids are references, and a missing connection silently shortens a path.
  const typeIds = new Set<string>()
  for (const t of doc.requestTypes ?? []) {
    if (typeIds.has(t.id)) {
      issues.push({ severity: 'error', code: 'DUPLICATE_REQUEST_TYPE_ID', message: `Duplicate request type id "${t.id}".`, entityIds: [t.id] })
    }
    typeIds.add(t.id)
    const missing = t.connectionIds.filter((id) => !connectionIds.has(id))
    if (missing.length > 0) {
      issues.push({
        severity: 'warning',
        code: 'REQUEST_TYPE_MISSING_CONNECTION',
        message: `Request type "${t.name}" uses ${missing.length === 1 ? 'a connection that does' : `${missing.length} connections that do`} not exist: ${missing.join(', ')}.`,
        entityIds: [t.id, ...missing],
      })
    }
  }

  return issues
}

export function hasErrors(issues: ValidationIssue[]): boolean {
  return issues.some((i) => i.severity === 'error')
}
