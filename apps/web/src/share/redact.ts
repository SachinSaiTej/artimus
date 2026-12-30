/**
 * What a share link leaves out by default: file paths, line numbers, code evidence,
 * queries, function names, descriptions from the code, and any metadata we do not know. Only listed fields stay, so a field added later is
 * private until someone decides otherwise. Component and API names stay, and decision
 * notes too: whether those are shared is asked separately (`withoutDecisions`).
 */
import { readFlows, type AalDocument } from '@artimus/aal-spec'
import { readDecision } from '../editor/decision'
import { readIngest, readSchedules } from '../editor/provenance'

type Metadata = Record<string, unknown>

function entityMetadata(metadata: Metadata): Metadata {
  const ingest = readIngest(metadata)
  const schedules = readSchedules(metadata)
  return {
    ...(schedules.length > 0 ? { schedules } : {}),
    ...(ingest?.unreached ? { unreached: true } : {}),
    // Present even when empty: it marks the entity as read from code.
    ...(ingest ? { ingest: { ...(ingest.synthetic ? { synthetic: true } : {}), ...(ingest.stale ? { stale: true } : {}) } } : {}),
  }
}

/** Classes and methods never go into a link, even when code locations do: every name in the code is too much to give away by accident. */
export function withoutCodeMap(doc: AalDocument): AalDocument {
  const { codeMap: _codeMap, ...metadata } = doc.metadata
  void _codeMap
  return { ...doc, metadata }
}

/** Decision notes, and why a design check was dismissed, are often written for oneself, so sharing them is a separate choice. */
export function withoutDecisions(doc: AalDocument): AalDocument {
  const { dismissedChecks: _dismissed, ...documentMetadata } = doc.metadata
  void _dismissed
  return {
    ...doc,
    metadata: documentMetadata,
    components: doc.components.map((c) => {
      const { decision: _decision, ...metadata } = c.metadata
      void _decision
      return { ...c, metadata }
    }),
  }
}

export function withoutCodeDetails(doc: AalDocument): AalDocument {
  const { challenge } = doc.metadata
  const flows = readFlows(doc).map(({ kind, name, method, path, timing, entry, gaps, steps }, index) => ({
    // Ids are built from file names.
    id: `flow-${index + 1}`,
    kind,
    name,
    ...(method ? { method } : {}),
    ...(path ? { path } : {}),
    ...(timing ? { timing } : {}),
    entry,
    steps: steps.map(({ from, to, label, async }) => ({ from, to, label, ...(async ? { async } : {}) })),
    gaps,
  }))
  return {
    ...doc,
    components: doc.components.map((c) => {
      const decision = readDecision(c.metadata)
      return { ...c, metadata: { ...entityMetadata(c.metadata), ...(decision ? { decision } : {}) } }
    }),
    connections: doc.connections.map((c) => ({ ...c, metadata: entityMetadata(c.metadata) })),
    groups: doc.groups.map((g) => ({ ...g, metadata: {} })),
    scenarios: doc.scenarios.map((s) => ({ ...s, metadata: {} })),
    metadata: {
      ...(typeof challenge === 'string' ? { challenge } : {}),
      ...(flows.length > 0 ? { flows } : {}),
    },
  }
}
