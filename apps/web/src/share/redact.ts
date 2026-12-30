/**
 * What a share link leaves out by default: file paths, line numbers, code evidence,
 * queries, function names, descriptions from the code, and any metadata we do not know. Only listed fields stay, so a field added later is
 * private until someone decides otherwise. Component and API names stay.
 */
import { readFlows, type AalDocument } from '@artimus/aal-spec'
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
    components: doc.components.map((c) => ({ ...c, metadata: entityMetadata(c.metadata) })),
    connections: doc.connections.map((c) => ({ ...c, metadata: entityMetadata(c.metadata) })),
    groups: doc.groups.map((g) => ({ ...g, metadata: {} })),
    scenarios: doc.scenarios.map((s) => ({ ...s, metadata: {} })),
    metadata: {
      ...(typeof challenge === 'string' ? { challenge } : {}),
      ...(flows.length > 0 ? { flows } : {}),
    },
  }
}
