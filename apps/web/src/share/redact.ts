/**
 * What a share link leaves out by default: file paths, line numbers, code evidence,
 * and any metadata we do not know. Only listed fields stay, so a field added later is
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

export function withoutCodeDetails(doc: AalDocument): AalDocument {
  const { challenge } = doc.metadata
  const flows = readFlows(doc).map(({ file: _file, line: _line, id: _id, steps, ...flow }, index) => ({
    ...flow,
    // Ids are built from file names.
    id: `flow-${index + 1}`,
    steps: steps.map(({ file: _stepFile, line: _stepLine, ...step }) => step),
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
