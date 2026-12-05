/**
 * The ArchitectureModel — the single source of truth for the entire application.
 *
 * This model is deliberately independent of any rendering library. It describes
 * *what* a software architecture is, never *how* it is drawn. Every source
 * (AI, local JSON, database, REST, user editing) must produce this same shape,
 * and every renderer consumes it through the Canvas Adapter seam.
 *
 * Terminology is semantic ("Architecture…"), never visual ("Diagram…"): a
 * diagram is only one possible visualization of the model.
 */

/**
 * The catalog of first-class architecture components. Declared as a readonly
 * tuple so it doubles as the runtime source for validation and UI enumeration
 * while `NodeType` stays a precise string-literal union at compile time.
 *
 * (Uses `as const` rather than a TS `enum` — the project compiles under
 * `erasableSyntaxOnly`, and a const tuple is both erasable and iterable.)
 */
export const NODE_TYPES = [
  'service',
  'database',
  'cache',
  'queue',
  'kafka',
  'redis',
  'apiGateway',
  'loadBalancer',
  'client',
  'worker',
  'storageBucket',
  'externalApi',
  'cdn',
  'cronJob',
  'authService',
] as const

export type NodeType = (typeof NODE_TYPES)[number]

/** Operational status of a node. Drives the status indicator in the renderer. */
export const NODE_STATUSES = ['healthy', 'degraded', 'down', 'planned'] as const
export type NodeStatus = (typeof NODE_STATUSES)[number]

/** How an edge is drawn. Semantic intent only — the adapter maps it to backend props. */
export const EDGE_LINE_KINDS = ['solid', 'dashed'] as const
export type EdgeLineKind = (typeof EDGE_LINE_KINDS)[number]

/** Arrowhead placement, expressing data-flow direction. */
export const EDGE_DIRECTIONS = ['forward', 'both', 'none'] as const
export type EdgeDirection = (typeof EDGE_DIRECTIONS)[number]

/**
 * Node metadata. The named keys are the well-known dimensions we render and
 * filter on today; the open index signature keeps the model forward-compatible
 * with future dimensions (cost, SLA, region…) without a breaking change.
 */
export interface NodeMetadata {
  technology?: string
  environment?: string
  cloudProvider?: string
  description?: string
  status?: NodeStatus
  tags?: string[]
  [key: string]: unknown
}

export interface EdgeMetadata {
  protocol?: string
  description?: string
  async?: boolean
  tags?: string[]
  [key: string]: unknown
}

export interface GroupMetadata {
  description?: string
  color?: string
  [key: string]: unknown
}

export interface ArchitectureMetadata {
  name?: string
  version?: string
  description?: string
  [key: string]: unknown
}

export interface EdgeStyle {
  line?: EdgeLineKind
  direction?: EdgeDirection
  /** Optional explicit color; falls back to a theme default in the adapter. */
  color?: string
}

/**
 * A single architecture component (service, database, cache…). Position and
 * size live on the node because they are properties of *this* model, not of any
 * particular renderer — a second renderer must lay out the same coordinates.
 * `width`/`height` are optional in source data; the parser fills per-type
 * defaults from the shape registry.
 */
export interface ArchitectureNode {
  id: string
  type: NodeType
  label: string
  x: number
  y: number
  width?: number
  height?: number
  metadata?: NodeMetadata
}

/** A directed relationship between two nodes (referenced by id). */
export interface ArchitectureEdge {
  id: string
  from: string
  to: string
  label?: string
  style?: EdgeStyle
  metadata?: EdgeMetadata
}

/** A logical grouping of nodes (bounded context, VPC, team boundary…). */
export interface ArchitectureGroup {
  id: string
  label: string
  nodeIds: string[]
  metadata?: GroupMetadata
}

/** The complete architecture. This is what the renderer turns into a diagram. */
export interface ArchitectureModel {
  nodes: ArchitectureNode[]
  edges: ArchitectureEdge[]
  groups?: ArchitectureGroup[]
  metadata?: ArchitectureMetadata
}
