/**
 * Data-driven mapping from what manifests say (container image, service name,
 * cloud resource type) to an AAL catalogue type. Adding a mapping is one line.
 * First match wins, so put specific patterns before general ones.
 */
import { getComponentTypeDef } from '@artimus/aal-spec'

export interface TypeRule {
  /** Short id shown in provenance evidence. */
  id: string
  pattern: RegExp
  type: string
}

/** Matched against the image *name* (registry and tag stripped), e.g. `bitnami/postgresql`. */
export const IMAGE_RULES: readonly TypeRule[] = [
  { id: 'postgres', pattern: /(^|\/)(postgres|postgresql|postgis|timescaledb|cockroach|yugabyte)/, type: 'relational_database' },
  { id: 'mysql', pattern: /(^|\/)(mysql|mariadb|percona|tidb)/, type: 'relational_database' },
  { id: 'mssql', pattern: /(^|\/)(mssql|azure-sql-edge|oracle)/, type: 'relational_database' },
  { id: 'mongo', pattern: /(^|\/)(mongo|mongodb)/, type: 'nosql_database' },
  { id: 'wide-column', pattern: /(^|\/)(cassandra|scylla|couchdb|couchbase|dynamodb|arangodb|neo4j|influxdb|clickhouse)/, type: 'nosql_database' },
  { id: 'redis', pattern: /(^|\/)(redis|valkey|keydb|dragonfly|memcached|hazelcast)/, type: 'cache' },
  { id: 'rabbitmq', pattern: /(^|\/)(rabbitmq|activemq|artemis|nats-streaming|sqs(?=$|[-_])|elasticmq)/, type: 'message_queue' },
  { id: 'kafka', pattern: /(^|\/)(kafka|cp-kafka|redpanda|nats|pulsar|kinesis)/, type: 'event_stream' },
  { id: 'search', pattern: /(^|\/)(elasticsearch|opensearch|solr|meilisearch|typesense)/, type: 'search_index' },
  { id: 'object-storage', pattern: /(^|\/)(minio|localstack|azurite|seaweedfs)/, type: 'object_storage' },
  { id: 'gateway', pattern: /(^|\/)(kong|tyk|krakend|apisix|gravitee)/, type: 'api_gateway' },
  { id: 'proxy', pattern: /(^|\/)(nginx|traefik|haproxy|envoy|caddy|httpd|apache)/, type: 'load_balancer' },
  { id: 'scheduler', pattern: /(^|\/)(airflow-scheduler|cron|ofelia)/, type: 'scheduler' },
]

/** Fallback when there is no image (built from source): matched against the service name. */
export const NAME_RULES: readonly TypeRule[] = [
  { id: 'name:load-generator', pattern: /(^|[-_])(loadgenerator|load-generator|loadgen|locust|k6|traffic-generator)($|[-_])/, type: 'client' },
  { id: 'name:proxy', pattern: /(^|[-_])(proxy|nginx|lb|loadbalancer|traefik|haproxy|ingress)($|[-_])/, type: 'load_balancer' },
  { id: 'name:gateway', pattern: /(^|[-_])(gateway|api-gateway|apigw|edge)($|[-_])/, type: 'api_gateway' },
  { id: 'name:worker', pattern: /(^|[-_])(worker|consumer|processor|jobs?|queue-worker)($|[-_])/, type: 'worker' },
  { id: 'name:scheduler', pattern: /(^|[-_])(scheduler|cron|beat)($|[-_])/, type: 'scheduler' },
  { id: 'name:cache', pattern: /(^|[-_])(cache|redis|memcached?)($|[-_])/, type: 'cache' },
  { id: 'name:queue', pattern: /(^|[-_])(queue|mq|rabbit|broker)($|[-_])/, type: 'message_queue' },
  { id: 'name:stream', pattern: /(^|[-_])(kafka|stream|events?)($|[-_])/, type: 'event_stream' },
  { id: 'name:search', pattern: /(^|[-_])(search|elastic|opensearch)($|[-_])/, type: 'search_index' },
  { id: 'name:mongo', pattern: /(^|[-_])mongo(db)?($|[-_])/, type: 'nosql_database' },
  { id: 'name:db', pattern: /(^|[-_])(db|database|postgres|mysql|sql)($|[-_])/, type: 'relational_database' },
]

export interface Classification {
  type: string
  confidence: number
  evidence: string
}

/** `registry.example.com:5000/team/postgres:16-alpine@sha256:…` → `team/postgres`. */
export function imageName(image: string): string {
  let name = image.trim().toLowerCase().split('@')[0]!
  const slash = name.lastIndexOf('/')
  const colon = name.lastIndexOf(':')
  if (colon > slash) name = name.slice(0, colon)
  const parts = name.split('/')
  // Drop a registry host (has a dot or port, or is localhost).
  if (parts.length > 1 && /[.:]|^localhost$/.test(parts[0]!)) parts.shift()
  return parts.join('/')
}

export function classify(input: { image?: string; name: string }): Classification {
  if (input.image) {
    const name = imageName(input.image)
    const rule = IMAGE_RULES.find((r) => r.pattern.test(name))
    if (rule) return { type: rule.type, confidence: 0.9, evidence: `image "${input.image}" matched rule ${rule.id}` }
  }
  const service = input.name.toLowerCase()
  const byName = NAME_RULES.find((r) => r.pattern.test(service))
  if (byName) return { type: byName.type, confidence: 0.6, evidence: `name "${input.name}" matched rule ${byName.id}` }
  return {
    type: 'service',
    confidence: input.image ? 0.5 : 0.4,
    evidence: input.image ? `image "${input.image}" matched no rule; assumed an application service` : 'built from source; assumed an application service',
  }
}

/** Rules must only produce catalogue types (checked by a unit test too). */
export function assertRuleTypesExist(): void {
  for (const rule of [...IMAGE_RULES, ...NAME_RULES]) {
    if (!getComponentTypeDef(rule.type)) throw new Error(`Rule ${rule.id} maps to unknown type ${rule.type}`)
  }
}
