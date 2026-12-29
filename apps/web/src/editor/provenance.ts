/** Read ingest provenance (`metadata.source`, `metadata.ingest`) for display. Pure. */
export interface ProvenanceView {
  file: string
  line: number
  detector: string
  confidence: number
  evidence: string
}

export interface IngestView {
  source: ProvenanceView | null
  stale: boolean
  synthetic: boolean
  /** Type the source now suggests when it differs from the kept type. */
  detectedType: string | null
  assumedConfig: string[]
  /** A connection whose call exists in the code, but no API or job was found that uses it. */
  unreached: boolean
}

/** Jobs a component starts, with how often each runs. */
export function readSchedules(metadata: Record<string, unknown>): { name: string; timing: string }[] {
  const stored = metadata.schedules
  if (!Array.isArray(stored)) return []
  return stored.flatMap((s: unknown) => (isRecord(s) && typeof s.name === 'string' && typeof s.timing === 'string' ? [{ name: s.name, timing: s.timing }] : []))
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

export function readIngest(metadata: Record<string, unknown>): IngestView | null {
  const source = isRecord(metadata.source) ? metadata.source : null
  const ingest = isRecord(metadata.ingest) ? metadata.ingest : null
  if (!source && !ingest) return null
  const view: ProvenanceView | null =
    source && typeof source.file === 'string' && typeof source.line === 'number'
      ? {
          file: source.file,
          line: source.line,
          detector: typeof source.detector === 'string' ? source.detector : 'unknown',
          confidence: typeof source.confidence === 'number' ? source.confidence : 0,
          evidence: typeof source.evidence === 'string' ? source.evidence : '',
        }
      : null
  return {
    source: view,
    stale: ingest?.stale === true,
    unreached: metadata.unreached === true,
    synthetic: ingest?.synthetic === true,
    detectedType: typeof ingest?.detectedType === 'string' ? ingest.detectedType : null,
    assumedConfig: Array.isArray(ingest?.assumedConfig) ? ingest.assumedConfig.filter((k): k is string => typeof k === 'string') : [],
  }
}
