/**
 * Component & connection catalogue — the **semantic**, vendor-neutral registry.
 *
 * This holds only meaning: a type's id, category, human label, default capacity /
 * latency, and the `simulationBehavior` id the simulation engine (M4) keys its
 * handlers off. It carries NO presentation (icons, colors, sizes) — those live in
 * the UI presentation registry in apps/web, mapped by `type`. Keeping AAL
 * asset-free is what lets any renderer or future provider mapping sit on top.
 */

export const COMPONENT_CATEGORIES = [
  'networking',
  'application',
  'data',
  'messaging',
  'resilience',
] as const
export type ComponentCategory = (typeof COMPONENT_CATEGORIES)[number]

/** Abstract behavior a component plays in a simulation (handlers implemented in M4). */
export const SIMULATION_BEHAVIORS = [
  'source', // originates traffic (client)
  'router', // forwards with little/no processing (dns, lb, gateway, cdn, firewall)
  'compute', // processes with capacity + latency (service, worker, ...)
  'datastore', // stateful store with capacity + latency (db, cache, storage, index)
  'queue', // buffers work (message queue)
  'stream', // pub/sub fan-out (event stream)
  'group', // logical boundary, not a processing node (replica group, AZ)
] as const
export type SimulationBehavior = (typeof SIMULATION_BEHAVIORS)[number]

export interface ComponentTypeDef {
  /** snake_case, vendor-neutral id used in AAL `component.type`. */
  type: string
  category: ComponentCategory
  /** Human display name (used by palette/inspector). */
  label: string
  simulationBehavior: SimulationBehavior
  /** Starting config applied when a component of this type is created. */
  defaultConfig: { capacityRps?: number; processingLatencyMs?: number }
}

export const COMPONENT_CATALOGUE: ComponentTypeDef[] = [
  // Networking
  { type: 'client', category: 'networking', label: 'Client', simulationBehavior: 'source', defaultConfig: {} },
  { type: 'dns', category: 'networking', label: 'DNS', simulationBehavior: 'router', defaultConfig: { capacityRps: 100000, processingLatencyMs: 1 } },
  { type: 'load_balancer', category: 'networking', label: 'Load Balancer', simulationBehavior: 'router', defaultConfig: { capacityRps: 20000, processingLatencyMs: 1 } },
  { type: 'api_gateway', category: 'networking', label: 'API Gateway', simulationBehavior: 'router', defaultConfig: { capacityRps: 10000, processingLatencyMs: 2 } },
  { type: 'cdn', category: 'networking', label: 'CDN', simulationBehavior: 'router', defaultConfig: { capacityRps: 50000, processingLatencyMs: 1 } },
  { type: 'firewall', category: 'networking', label: 'Firewall', simulationBehavior: 'router', defaultConfig: { capacityRps: 30000, processingLatencyMs: 1 } },

  // Application
  { type: 'service', category: 'application', label: 'Service', simulationBehavior: 'compute', defaultConfig: { capacityRps: 2000, processingLatencyMs: 20 } },
  { type: 'worker', category: 'application', label: 'Worker', simulationBehavior: 'compute', defaultConfig: { capacityRps: 500, processingLatencyMs: 50 } },
  { type: 'scheduler', category: 'application', label: 'Scheduler', simulationBehavior: 'compute', defaultConfig: { capacityRps: 100, processingLatencyMs: 10 } },
  { type: 'serverless_function', category: 'application', label: 'Serverless Function', simulationBehavior: 'compute', defaultConfig: { capacityRps: 1000, processingLatencyMs: 30 } },

  // Data
  { type: 'relational_database', category: 'data', label: 'Relational Database', simulationBehavior: 'datastore', defaultConfig: { capacityRps: 1000, processingLatencyMs: 10 } },
  { type: 'nosql_database', category: 'data', label: 'NoSQL Database', simulationBehavior: 'datastore', defaultConfig: { capacityRps: 5000, processingLatencyMs: 5 } },
  { type: 'cache', category: 'data', label: 'Cache', simulationBehavior: 'datastore', defaultConfig: { capacityRps: 50000, processingLatencyMs: 1 } },
  { type: 'object_storage', category: 'data', label: 'Object Storage', simulationBehavior: 'datastore', defaultConfig: { capacityRps: 5000, processingLatencyMs: 15 } },
  { type: 'search_index', category: 'data', label: 'Search Index', simulationBehavior: 'datastore', defaultConfig: { capacityRps: 3000, processingLatencyMs: 8 } },

  // Messaging
  { type: 'message_queue', category: 'messaging', label: 'Message Queue', simulationBehavior: 'queue', defaultConfig: { capacityRps: 10000, processingLatencyMs: 2 } },
  { type: 'event_stream', category: 'messaging', label: 'Event Stream', simulationBehavior: 'stream', defaultConfig: { capacityRps: 20000, processingLatencyMs: 2 } },

  // Resilience / deployment boundaries
  { type: 'replica_group', category: 'resilience', label: 'Replica Group', simulationBehavior: 'group', defaultConfig: {} },
  { type: 'availability_zone', category: 'resilience', label: 'Availability Zone', simulationBehavior: 'group', defaultConfig: {} },
]

const CATALOGUE_BY_TYPE = new Map<string, ComponentTypeDef>(
  COMPONENT_CATALOGUE.map((def) => [def.type, def]),
)

export const KNOWN_COMPONENT_TYPES: readonly string[] = COMPONENT_CATALOGUE.map((d) => d.type)

export function getComponentTypeDef(type: string): ComponentTypeDef | undefined {
  return CATALOGUE_BY_TYPE.get(type)
}

export function isKnownComponentType(type: string): boolean {
  return CATALOGUE_BY_TYPE.has(type)
}

export function listComponentTypesByCategory(category: ComponentCategory): ComponentTypeDef[] {
  return COMPONENT_CATALOGUE.filter((d) => d.category === category)
}

// --- Connections -----------------------------------------------------------

/** Interaction semantics of a connection (how traffic flows across it). */
export const CONNECTION_TYPES = ['synchronous', 'asynchronous', 'replication'] as const
export type ConnectionType = (typeof CONNECTION_TYPES)[number]

/** Well-known protocols (open set — any string is accepted on `connection.protocol`). */
export const KNOWN_PROTOCOLS = [
  'HTTP',
  'HTTPS',
  'gRPC',
  'JDBC',
  'SQL',
  'event',
  'queue',
  'stream',
  'replication',
  'tcp',
] as const
