/**
 * What detectors report. Detectors are pure functions from file text to
 * detections; they never execute anything and never copy secret-bearing values
 * (environment variable *values* are only inspected for hostnames, never stored).
 */
import type { CodeService, ConnectionType } from '@artimus/aal-spec'

export type DetectorName = 'compose' | 'kubernetes' | 'terraform' | 'source'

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
  /** Host names other services reach it by, when they differ from its name. */
  hosts?: string[]
  /** Hosts its settings name that are not part of this repository. Host names only. */
  peers?: string[]
  /** Folder its image is built from, relative to the ingested root. */
  build?: string
  /** What its source code showed. */
  code?: { language: string; endpoints: number; file: string; line: number }
  /** Jobs it starts, with their timing. */
  schedules?: { name: string; timing: string }[]
  /** Reached by the code but not part of this repository. */
  outside?: boolean
}

export interface DetectedConnection {
  fromKey: string
  toKey: string
  type: ConnectionType
  protocol?: string
  source: Provenance
  /** Calls in the code behind this connection. */
  calls?: CodeEvidence[]
  /** The code has the call, but no API, message, job, or start-up code was found that gets there. */
  unreached?: boolean
}

export interface CodeEvidence {
  /** `GET /owners/{id}`, `publish orders`, `query`. */
  label: string
  file: string
  line: number
}

export interface FlowStep extends CodeEvidence {
  fromKey: string
  toKey: string
  async?: boolean
  /** Function the call is written in. */
  in?: string
  /** What a database step runs, with values masked. */
  query?: { kind: 'sql' | 'code'; text: string }
}

/** The path of one API, message, or scheduled job through the system. */
export interface DetectedFlow {
  /** Stable across re-ingests. */
  id: string
  kind: 'http' | 'grpc' | 'message' | 'schedule'
  /** `GET /owners/{ownerId}`. */
  name: string
  method?: string
  path?: string
  /** Scheduled jobs and background loops: `every 5 minutes`. */
  timing?: string
  /** First sentence of the documentation of the function it runs. */
  description?: string
  entryKey: string
  /** Method of the code map that handles it. */
  handler?: { key: string; method: string }
  file: string
  line: number
  steps: FlowStep[]
  /** What could not be followed, in plain words. */
  gaps: string[]
}

export interface Detections {
  components: DetectedComponent[]
  connections: DetectedConnection[]
  /** Things the detector saw but could not map (shown in the CLI report). */
  notes: string[]
  flows?: DetectedFlow[]
  /** Classes and methods per service, with component keys in place of ids. */
  code?: CodeService[]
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
