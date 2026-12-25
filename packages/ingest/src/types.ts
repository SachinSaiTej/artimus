/**
 * What detectors report. Detectors are pure functions from file text to
 * detections; they never execute anything and never copy secret-bearing values
 * (environment variable *values* are only inspected for hostnames, never stored).
 */
import type { ConnectionType } from '@artimus/aal-spec'

export type DetectorName = 'compose' | 'kubernetes' | 'terraform'

/** Where an entity came from. Stored verbatim as `metadata.source`. */
export interface Provenance {
  /** Path relative to the ingested root, with forward slashes. */
  file: string
  /** 1-based line of the defining block. */
  line: number
  detector: DetectorName
  /** 0–1: how sure the type / connection mapping is. */
  confidence: number
  /** Human-readable reason, e.g. `image "redis:7" matched rule redis`. */
  evidence: string
}

export interface DetectedComponent {
  /** Stable provenance key, e.g. `compose:docker-compose.yml#orders`. Used to merge re-ingests. */
  key: string
  name: string
  type: string
  source: Provenance
  /** Container image or cloud resource type, when known. */
  provider?: string
  replicas?: number
  /** Host-published ports / public ingress: a candidate entry point for users. */
  public?: boolean
}

export interface DetectedConnection {
  fromKey: string
  toKey: string
  type: ConnectionType
  protocol?: string
  source: Provenance
}

export interface Detections {
  components: DetectedComponent[]
  connections: DetectedConnection[]
  /** Things the detector saw but could not map (shown in the CLI report). */
  notes: string[]
}

export interface SourceFile {
  /** Relative path, forward slashes. */
  path: string
  text: string
}

export interface Detector {
  name: DetectorName
  /** Cheap filename test before reading content. */
  matches: (path: string) => boolean
  detect: (files: SourceFile[]) => Detections
}

export function emptyDetections(): Detections {
  return { components: [], connections: [], notes: [] }
}
