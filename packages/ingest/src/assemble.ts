/**
 * Turn detections into an AAL document. Every change goes through `applyCommand`
 * (one batch), so ingested output meets exactly the same rules as a human edit.
 * Capacity/latency come from catalogue defaults and are marked as assumed.
 */
import {
  applyCommand,
  checkAalDocument,
  createComponent,
  createEmptyAalDocument,
  CODE_MAP_VERSION,
  getComponentTypeDef,
  type AalCommand,
  type AalComponent,
  type AalDocument,
  type ValidationIssue,
} from '@artimus/aal-spec'
import { mapCodeComponents } from './code-components'
import type { DetectedComponent, DetectedFlow, Detections, Provenance } from './types'

export const USERS_KEY = 'synthetic:users'
export const BASELINE_SCENARIO_ID = 'ingested-baseline'
export const BASELINE_RATE_RPS = 100

export class IngestError extends Error {
  readonly issues: ValidationIssue[]
  constructor(message: string, issues: ValidationIssue[]) {
    super(message)
    this.issues = issues
  }
}

export function slug(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'component'
}

function uniqueId(base: string, taken: Set<string>): string {
  let id = base
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`
  taken.add(id)
  return id
}

function isEntryCandidate(type: string): boolean {
  const behavior = getComponentTypeDef(type)?.simulationBehavior
  // Schedulers start work themselves; users do not call them.
  return type !== 'scheduler' && (behavior === 'router' || behavior === 'compute')
}

export interface AssembleOptions {
  systemId: string
  systemName: string
  description?: string
}

/** Build the document. Throws IngestError if the result would have validation errors. */
export function assemble(detections: Detections, options: AssembleOptions): { doc: AalDocument; idByKey: Map<string, string> } {
  const takenIds = new Set<string>()
  const takenNames = new Set<string>()
  const idByKey = new Map<string, string>()
  const commands: AalCommand[] = []

  const components = [...detections.components].sort((a, b) => a.key.localeCompare(b.key))
  for (const detected of components) {
    if (idByKey.has(detected.key)) continue
    const id = uniqueId(slug(detected.name), takenIds)
    idByKey.set(detected.key, id)
    commands.push({ op: 'addComponent', component: toComponent(detected, id, takenNames) })
  }

  const takenConnectionIds = new Set<string>()
  const linked = new Set<string>()
  const inbound = new Set<string>()
  for (const c of detections.connections) {
    const from = idByKey.get(c.fromKey)
    const to = idByKey.get(c.toKey)
    if (!from || !to || from === to || linked.has(`${from}>${to}`)) continue
    linked.add(`${from}>${to}`)
    inbound.add(to)
    commands.push({
      op: 'connect',
      connection: {
        id: uniqueId(`${from}-to-${to}`, takenConnectionIds),
        from,
        to,
        type: c.type,
        ...(c.protocol ? { protocol: c.protocol } : {}),
        config: {},
        metadata: { source: provenanceOf(c.source), ...(c.calls ? { calls: c.calls } : {}), ...(c.unreached ? { unreached: true } : {}) },
      },
    })
  }

  // Entry point: a detected client (e.g. a load generator), else a synthetic "Users"
  // client feeding the public entry points, so the result simulates.
  const detectedClient = components.find((c) => c.type === 'client')
  const candidates = components.filter((c) => isEntryCandidate(c.type) && !inbound.has(idByKey.get(c.key)!))
  // Code shows which services offer APIs to the outside, even if something else also calls them.
  const publicOnes = detections.flows?.length ? components.filter((c) => isEntryCandidate(c.type) && c.public) : candidates.filter((c) => c.public)
  const entries = detectedClient ? [] : publicOnes.length > 0 ? publicOnes : candidates
  if (detectedClient) commands.push(baselineScenario(idByKey.get(detectedClient.key)!))
  if (entries.length > 0) {
    const usersId = uniqueId('users', takenIds)
    idByKey.set(USERS_KEY, usersId)
    commands.push({
      op: 'addComponent',
      component: {
        ...createComponent('client', { x: 0, y: 0 }, usersId, takenNames),
        name: uniqueName('Users', takenNames),
        metadata: { ingest: { key: USERS_KEY, synthetic: true, reason: 'Entry point added so the system can be simulated.' } },
      },
    })
    for (const entry of entries) {
      const to = idByKey.get(entry.key)!
      commands.push({
        op: 'connect',
        connection: {
          id: uniqueId(`${usersId}-to-${to}`, takenConnectionIds),
          from: usersId,
          to,
          type: 'synchronous',
          config: {},
          metadata: { ingest: { synthetic: true, reason: entry.public ? 'Publishes a port / public ingress.' : 'Nothing else calls it.' } },
        },
      })
    }
    commands.push(baselineScenario(usersId))
  }

  if (!detectedClient && entries.length === 0) {
    // Nothing but scheduled work: the clock is what starts it.
    const clock = components.find((c) => c.type === 'scheduler')
    if (clock) commands.push(baselineScenario(idByKey.get(clock.key)!, 1))
  }

  const base = createEmptyAalDocument({
    id: slug(options.systemId),
    name: options.systemName,
    ...(options.description ? { description: options.description } : {}),
  })
  const result = applyCommand(base, { op: 'batch', commands })
  if (!result.ok) throw new IngestError('Ingested architecture failed validation.', result.issues)
  const errors = checkAalDocument(result.doc).filter((i) => i.severity === 'error')
  if (errors.length > 0) throw new IngestError('Ingested architecture failed validation.', errors)
  const flows = (detections.flows ?? []).map((f) => toFlow(f, idByKey))
  const services = mapCodeComponents(detections.code ?? [], (key) => idByKey.get(key))
  return { doc: { ...result.doc, metadata: { ...result.doc.metadata, createdWith: 'artimus ingest', ...(flows.length ? { flows } : {}), ...(services.length ? { codeMap: { version: CODE_MAP_VERSION, services } } : {}) } }, idByKey }
}

/**
 * Only these fields may leave the reader. Its records also hold literals from the
 * source code, which can be secrets, and a structural type lets extra fields through.
 */
function provenanceOf({ file, line, detector, confidence, evidence }: Provenance): Provenance {
  return { file, line, detector, confidence, evidence }
}

/** Flows as stored in `metadata.flows`: component keys become component ids. */
function toFlow({ entryKey, steps, handler, ...flow }: DetectedFlow, idByKey: Map<string, string>): Record<string, unknown> {
  return {
    ...flow,
    entry: idByKey.get(entryKey)!,
    ...(handler ? { handler: { component: idByKey.get(handler.key)!, method: handler.method } } : {}),
    steps: steps.map(({ fromKey, toKey, ...step }) => ({ from: idByKey.get(fromKey)!, to: idByKey.get(toKey)!, ...step })),
  }
}

function baselineScenario(entryComponentId: string, arrivalRatePerSec = BASELINE_RATE_RPS): AalCommand {
  return {
    op: 'addScenario',
    scenario: {
      id: BASELINE_SCENARIO_ID,
      name: 'Ingested baseline',
      workload: { entryComponentId, arrivalRatePerSec },
      seed: 42,
      durationSeconds: 60,
      faults: [],
      overrides: {},
      metadata: { ingest: { assumed: true, reason: 'Placeholder traffic; set a real rate.' } },
    },
  }
}

function uniqueName(name: string, taken: Set<string>): string {
  let candidate = name
  for (let n = 2; taken.has(candidate); n++) candidate = `${name} ${n}`
  taken.add(candidate)
  return candidate
}

function toComponent(detected: DetectedComponent, id: string, takenNames: Set<string>): AalComponent {
  const base = createComponent(detected.type, { x: 0, y: 0 }, id, [])
  const assumed = Object.keys(base.config)
  return {
    ...base,
    name: uniqueName(detected.name, takenNames),
    config: { ...base.config, ...(detected.replicas ? { replicas: detected.replicas } : {}) },
    metadata: {
      source: provenanceOf(detected.source),
      ingest: { key: detected.key, ...(assumed.length ? { assumedConfig: assumed } : {}) },
      ...(detected.provider ? { provider: detected.provider } : {}),
      ...(detected.code ? { code: detected.code } : {}),
      ...(detected.schedules ? { schedules: detected.schedules } : {}),
      ...(detected.outside ? { outside: true } : {}),
    },
  }
}
