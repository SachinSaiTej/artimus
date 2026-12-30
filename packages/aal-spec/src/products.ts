/**
 * Products and clouds: which real product a component is, what it is called on AWS,
 * Google Cloud, or Azure, and when to choose it.
 *
 * A component's `type` stays neutral. The product is a choice on top of it that changes
 * the name, the logo, and the advice, and never a number: real limits and prices depend
 * on machine sizes and setup.
 */
import { placements, placesOf, regionOf } from './places'
import type { AalComponent, AalDocument, Cloud } from './types'

export const CLOUD_NAMES: Readonly<Record<Cloud, string>> = { aws: 'AWS', gcp: 'Google Cloud', azure: 'Azure' }

export interface CloudService {
  /** Stable id, such as `aws/rds`. Renderers map it to a logo; not every service has one. */
  id: string
  name: string
}

type Services = Partial<Record<Cloud, CloudService>>

export interface ProductDef {
  id: string
  name: string
  /** The component types it can be. */
  types: readonly string[]
  /** When to choose it, in a line or two. */
  when: string
  /** Set for a service that only one cloud sells. */
  cloud?: Cloud
  /** What each cloud calls it. A missing cloud has no service for it. */
  services: Services
  /** Recognises it in `metadata.provider`: a container image or a Terraform resource type. */
  provider?: RegExp
}

const s = (id: string, name: string): CloudService => ({ id, name })

const RELATIONAL = ['relational_database']
const NOSQL = ['nosql_database']
const CACHE = ['cache']
const STORAGE = ['object_storage']
const SEARCH = ['search_index']
const QUEUE = ['message_queue']
const STREAM = ['event_stream']
const MESSAGING = ['message_queue', 'event_stream']
const RUNS_CODE = ['service', 'worker']

export const PRODUCTS: readonly ProductDef[] = [
  // Relational databases
  { id: 'postgresql', name: 'PostgreSQL', types: RELATIONAL, provider: /(^|[/_-])(postgres|postgis)/, when: 'The usual first choice: rich queries, JSON, and extensions, with strict transactions.', services: { aws: s('aws/rds', 'Amazon RDS for PostgreSQL'), gcp: s('gcp/cloud-sql', 'Cloud SQL for PostgreSQL'), azure: s('azure/postgresql', 'Azure Database for PostgreSQL') } },
  { id: 'mysql', name: 'MySQL', types: RELATIONAL, provider: /(^|[/_-])mysql/, when: 'Mostly simple reads and writes, or a team and tools that already know it.', services: { aws: s('aws/rds', 'Amazon RDS for MySQL'), gcp: s('gcp/cloud-sql', 'Cloud SQL for MySQL'), azure: s('azure/mysql', 'Azure Database for MySQL') } },
  { id: 'mariadb', name: 'MariaDB', types: RELATIONAL, provider: /(^|[/_-])mariadb/, when: 'Close to MySQL, and developed in the open by its own foundation.', services: { aws: s('aws/rds', 'Amazon RDS for MariaDB') } },
  { id: 'sql_server', name: 'SQL Server', types: RELATIONAL, provider: /mssql|sql-?server/, when: 'Your applications are built on .NET and Microsoft tools.', services: { aws: s('aws/rds', 'Amazon RDS for SQL Server'), gcp: s('gcp/cloud-sql', 'Cloud SQL for SQL Server'), azure: s('azure/sql-database', 'Azure SQL Database') } },
  { id: 'aurora', name: 'Amazon Aurora', types: RELATIONAL, cloud: 'aws', provider: /^aws_rds_cluster/, when: 'You want MySQL or PostgreSQL on AWS with fast failover and many read copies.', services: { aws: s('aws/aurora', 'Amazon Aurora') } },
  { id: 'spanner', name: 'Spanner', types: RELATIONAL, cloud: 'gcp', provider: /^google_spanner/, when: 'You need SQL transactions that stay correct across regions, at a very large scale.', services: { gcp: s('gcp/spanner', 'Spanner') } },

  // NoSQL databases
  { id: 'mongodb', name: 'MongoDB', types: NOSQL, provider: /(^|[/_-])mongo/, when: 'Records are documents whose fields differ, and you query them in many ways.', services: { aws: s('aws/documentdb', 'Amazon DocumentDB'), gcp: s('gcp/firestore', 'Firestore with MongoDB compatibility'), azure: s('azure/cosmos-db', 'Azure Cosmos DB for MongoDB') } },
  { id: 'cassandra', name: 'Cassandra', types: NOSQL, provider: /(^|[/_-])cassandra/, when: 'Very many writes over several regions, and you know your queries in advance.', services: { aws: s('aws/keyspaces', 'Amazon Keyspaces'), azure: s('azure/cassandra', 'Azure Managed Instance for Apache Cassandra') } },
  { id: 'dynamodb', name: 'Amazon DynamoDB', types: NOSQL, cloud: 'aws', provider: /dynamodb/, when: 'Lookups by key at any scale on AWS, with no servers to run. Plan the keys first.', services: { aws: s('aws/dynamodb', 'Amazon DynamoDB') } },
  { id: 'firestore', name: 'Firestore', types: NOSQL, cloud: 'gcp', provider: /^google_firestore/, when: 'Documents for web and mobile apps that need live updates.', services: { gcp: s('gcp/firestore', 'Firestore') } },
  { id: 'bigtable', name: 'Bigtable', types: NOSQL, cloud: 'gcp', provider: /^google_bigtable/, when: 'Huge amounts of time series or events, read by key or by key range.', services: { gcp: s('gcp/bigtable', 'Bigtable') } },
  { id: 'cosmos_db', name: 'Azure Cosmos DB', types: NOSQL, cloud: 'azure', provider: /^azurerm_cosmosdb/, when: 'Documents on Azure that must be close to users in several regions.', services: { azure: s('azure/cosmos-db', 'Azure Cosmos DB') } },

  // Caches
  { id: 'redis', name: 'Redis', types: CACHE, provider: /(^|[/_-])redis/, when: 'You need more than plain values: counters, sorted lists, locks, or expiry.', services: { aws: s('aws/elasticache', 'Amazon ElastiCache for Redis'), gcp: s('gcp/memorystore', 'Memorystore for Redis'), azure: s('azure/managed-redis', 'Azure Managed Redis') } },
  { id: 'valkey', name: 'Valkey', types: CACHE, provider: /(^|[/_-])valkey/, when: 'You want what Redis does under a permissive open source licence.', services: { aws: s('aws/elasticache', 'Amazon ElastiCache for Valkey'), gcp: s('gcp/memorystore', 'Memorystore for Valkey') } },
  { id: 'memcached', name: 'Memcached', types: CACHE, provider: /(^|[/_-])memcached/, when: 'Plain values only, kept as simply as possible, and losing them is fine.', services: { aws: s('aws/elasticache', 'Amazon ElastiCache for Memcached'), gcp: s('gcp/memorystore', 'Memorystore for Memcached') } },

  // Object storage
  { id: 's3', name: 'Amazon S3', types: STORAGE, cloud: 'aws', provider: /^aws_s3/, when: 'Files on AWS. Most tools can read from it and write to it.', services: { aws: s('aws/s3', 'Amazon S3') } },
  { id: 'cloud_storage', name: 'Cloud Storage', types: STORAGE, cloud: 'gcp', provider: /^google_storage/, when: 'Files on Google Cloud, next to BigQuery and its other data tools.', services: { gcp: s('gcp/cloud-storage', 'Cloud Storage') } },
  { id: 'blob_storage', name: 'Azure Blob Storage', types: STORAGE, cloud: 'azure', provider: /^azurerm_storage/, when: 'Files on Azure.', services: { azure: s('azure/storage', 'Azure Blob Storage') } },
  { id: 'minio', name: 'MinIO', types: STORAGE, provider: /(^|[/_-])minio/, when: 'You run your own servers and want storage that works like S3.', services: {} },

  // Search
  { id: 'elasticsearch', name: 'Elasticsearch', types: SEARCH, provider: /elasticsearch/, when: 'Full-text search and log analysis with the newest features from Elastic.', services: {} },
  { id: 'opensearch', name: 'OpenSearch', types: SEARCH, provider: /opensearch/, when: 'Much the same search under a permissive open source licence, and managed by AWS.', services: { aws: s('aws/opensearch', 'Amazon OpenSearch Service') } },
  { id: 'azure_ai_search', name: 'Azure AI Search', types: SEARCH, cloud: 'azure', provider: /^azurerm_search/, when: 'Search on Azure with no servers to run, including search by meaning.', services: { azure: s('azure/ai-search', 'Azure AI Search') } },

  // Messaging
  { id: 'kafka', name: 'Kafka', types: MESSAGING, provider: /kafka|_msk_/, when: 'Many consumers read the same events, or events must be replayed later. Made for high volume.', services: { aws: s('aws/msk', 'Amazon MSK'), gcp: s('gcp/kafka', 'Managed Service for Apache Kafka'), azure: s('azure/event-hubs', 'Azure Event Hubs') } },
  { id: 'rabbitmq', name: 'RabbitMQ', types: QUEUE, provider: /rabbitmq/, when: 'Jobs handed to workers, with routing rules and retries per message. Simpler to run than Kafka.', services: { aws: s('aws/mq', 'Amazon MQ for RabbitMQ') } },
  { id: 'activemq', name: 'ActiveMQ', types: QUEUE, provider: /activemq|artemis/, when: 'Java applications that already use JMS.', services: { aws: s('aws/mq', 'Amazon MQ for ActiveMQ') } },
  { id: 'nats', name: 'NATS', types: MESSAGING, provider: /(^|[/_-])nats/, when: 'Small, very fast messages between services, with little to run.', services: {} },
  { id: 'sqs', name: 'Amazon SQS', types: QUEUE, cloud: 'aws', provider: /_sqs_/, when: 'A simple job queue on AWS with nothing to run. Each message goes to one worker.', services: { aws: s('aws/sqs', 'Amazon SQS') } },
  { id: 'service_bus', name: 'Azure Service Bus', types: QUEUE, cloud: 'azure', provider: /^azurerm_servicebus/, when: 'Queues and topics on Azure that need ordering or transactions.', services: { azure: s('azure/service-bus', 'Azure Service Bus') } },
  { id: 'pubsub', name: 'Pub/Sub', types: MESSAGING, cloud: 'gcp', provider: /^google_pubsub/, when: 'Messages on Google Cloud, to one or many readers, with nothing to size.', services: { gcp: s('gcp/pubsub', 'Pub/Sub') } },
  { id: 'kinesis', name: 'Amazon Kinesis', types: STREAM, cloud: 'aws', provider: /_kinesis_/, when: 'Event streams on AWS that feed Lambda or analytics, without running Kafka.', services: { aws: s('aws/kinesis', 'Amazon Kinesis Data Streams') } },
  { id: 'event_hubs', name: 'Azure Event Hubs', types: STREAM, cloud: 'azure', provider: /^azurerm_eventhub/, when: 'Event streams on Azure. Kafka clients can connect to it.', services: { azure: s('azure/event-hubs', 'Azure Event Hubs') } },
  { id: 'pulsar', name: 'Pulsar', types: STREAM, provider: /pulsar/, when: 'Streams and queues in one system, with many teams kept apart.', services: {} },

  // Networking
  { id: 'nginx', name: 'NGINX', types: ['load_balancer', 'api_gateway'], provider: /(^|[/_-])nginx/, when: 'A small, well-known proxy that can also serve files and keep simple caches.', services: {} },
  { id: 'haproxy', name: 'HAProxy', types: ['load_balancer'], provider: /haproxy/, when: 'Only balancing, at very high volume, with detailed health checks.', services: {} },
  { id: 'envoy', name: 'Envoy', types: ['load_balancer', 'api_gateway'], provider: /envoy/, when: 'Many services calling each other, with settings that change while it runs.', services: {} },
  { id: 'kong', name: 'Kong', types: ['api_gateway'], provider: /(^|[/_-])kong/, when: 'Logins, rate limits, and other API rules added as plugins, on any cloud.', services: {} },
  { id: 'cloudflare', name: 'Cloudflare', types: ['cdn', 'dns', 'firewall'], provider: /^cloudflare/, when: 'One provider for CDN, DNS, and protection from attacks, in front of any cloud.', services: {} },
  { id: 'fastly', name: 'Fastly', types: ['cdn'], provider: /fastly/, when: 'Content that changes often and must be cleared from the cache at once.', services: {} },

  // Running code
  { id: 'kubernetes', name: 'Kubernetes', types: RUNS_CODE, provider: /kubernetes|_eks_|_gke_|container_cluster/, when: 'Many services and a team that can run a cluster. It works the same on every cloud.', services: { aws: s('aws/eks', 'Amazon EKS'), gcp: s('gcp/gke', 'Google Kubernetes Engine'), azure: s('azure/aks', 'Azure Kubernetes Service') } },
  { id: 'virtual_machines', name: 'Virtual machines', types: RUNS_CODE, when: 'Software that needs its own machine, or full control over the system.', services: { aws: s('aws/ec2', 'Amazon EC2'), gcp: s('gcp/compute-engine', 'Compute Engine'), azure: s('azure/virtual-machines', 'Azure Virtual Machines') } },
  { id: 'cron', name: 'cron', types: ['scheduler'], when: 'A few simple jobs at fixed times on one machine.', services: {} },
  { id: 'airflow', name: 'Airflow', types: ['scheduler'], provider: /airflow/, when: 'Data jobs that depend on each other and must be run again for past days.', services: { aws: s('aws/mwaa', 'Amazon MWAA'), gcp: s('gcp/composer', 'Cloud Composer') } },
]

const CONTAINERS: Services = { aws: s('aws/fargate', 'Amazon ECS on Fargate'), gcp: s('gcp/cloud-run', 'Cloud Run'), azure: s('azure/container-apps', 'Azure Container Apps') }

/** What a cloud offers for a type while no product is chosen. */
const TYPE_SERVICES: Readonly<Record<string, Services>> = {
  relational_database: { aws: s('aws/rds', 'Amazon RDS'), gcp: s('gcp/cloud-sql', 'Cloud SQL'), azure: s('azure/sql-database', 'Azure SQL Database') },
  nosql_database: { aws: s('aws/dynamodb', 'Amazon DynamoDB'), gcp: s('gcp/firestore', 'Firestore'), azure: s('azure/cosmos-db', 'Azure Cosmos DB') },
  cache: { aws: s('aws/elasticache', 'Amazon ElastiCache'), gcp: s('gcp/memorystore', 'Memorystore'), azure: s('azure/managed-redis', 'Azure Managed Redis') },
  object_storage: { aws: s('aws/s3', 'Amazon S3'), gcp: s('gcp/cloud-storage', 'Cloud Storage'), azure: s('azure/storage', 'Azure Blob Storage') },
  search_index: { aws: s('aws/opensearch', 'Amazon OpenSearch Service'), azure: s('azure/ai-search', 'Azure AI Search') },
  message_queue: { aws: s('aws/sqs', 'Amazon SQS'), gcp: s('gcp/pubsub', 'Pub/Sub'), azure: s('azure/service-bus', 'Azure Service Bus') },
  event_stream: { aws: s('aws/kinesis', 'Amazon Kinesis Data Streams'), gcp: s('gcp/pubsub', 'Pub/Sub'), azure: s('azure/event-hubs', 'Azure Event Hubs') },
  load_balancer: { aws: s('aws/elb', 'Elastic Load Balancing'), gcp: s('gcp/load-balancing', 'Cloud Load Balancing'), azure: s('azure/application-gateway', 'Azure Application Gateway') },
  api_gateway: { aws: s('aws/api-gateway', 'Amazon API Gateway'), gcp: s('gcp/api-gateway', 'API Gateway'), azure: s('azure/api-management', 'Azure API Management') },
  cdn: { aws: s('aws/cloudfront', 'Amazon CloudFront'), gcp: s('gcp/cdn', 'Cloud CDN'), azure: s('azure/front-door', 'Azure Front Door') },
  dns: { aws: s('aws/route-53', 'Amazon Route 53'), gcp: s('gcp/dns', 'Cloud DNS'), azure: s('azure/dns', 'Azure DNS') },
  firewall: { aws: s('aws/waf', 'AWS WAF'), gcp: s('gcp/armor', 'Cloud Armor'), azure: s('azure/waf', 'Azure Web Application Firewall') },
  service: CONTAINERS,
  worker: CONTAINERS,
  serverless_function: { aws: s('aws/lambda', 'AWS Lambda'), gcp: s('gcp/functions', 'Cloud Run functions'), azure: s('azure/functions', 'Azure Functions') },
  scheduler: { aws: s('aws/eventbridge', 'Amazon EventBridge Scheduler'), gcp: s('gcp/scheduler', 'Cloud Scheduler'), azure: s('azure/logic-apps', 'Azure Logic Apps') },
}

const BY_ID = new Map(PRODUCTS.map((p) => [p.id, p]))

export const productsFor = (type: string): ProductDef[] => PRODUCTS.filter((p) => p.types.includes(type))

export const getProduct = (id: string): ProductDef | undefined => BY_ID.get(id)

export interface ComponentProduct {
  id: string
  name: string
  /** `chosen` in the design, or `recognised` from the code it was imported from. */
  source: 'chosen' | 'recognised'
  /** Missing for a product this list does not know. */
  def?: ProductDef
}

export function productOf(component: Pick<AalComponent, 'type' | 'product' | 'metadata'>): ComponentProduct | null {
  if (component.product) {
    const def = BY_ID.get(component.product)
    return { id: component.product, name: def?.name ?? component.product, source: 'chosen', ...(def ? { def } : {}) }
  }
  const { provider } = component.metadata
  if (typeof provider !== 'string') return null
  const text = provider.toLowerCase()
  const def = PRODUCTS.find((p) => p.types.includes(component.type) && p.provider?.test(text))
  return def ? { id: def.id, name: def.name, source: 'recognised', def } : null
}

export interface ComponentTechnology {
  product: ComponentProduct | null
  /** What it is called on each cloud it runs on. */
  services: (CloudService & { cloud: Cloud })[]
  /** Clouds it runs on that have no service for the product. */
  without: Cloud[]
  /** Short text for a diagram: "Kafka · Amazon MSK". Null when nothing is decided. */
  label: string | null
}

/** The clouds a component runs on: those of its regions, or else the design's. */
function cloudsOf(doc: AalDocument, regions: readonly (Cloud | undefined)[]): Cloud[] {
  const clouds = regions.length > 0 ? regions : [doc.cloud]
  return [...new Set(clouds.filter((c): c is Cloud => c !== undefined))]
}

/** componentId → its product and what it is called where it runs. */
export function technologies(doc: AalDocument): Map<string, ComponentTechnology> {
  const places = placesOf(doc)
  const where = placements(doc)
  const cloudOfRegion = new Map(places.map((p) => [p.id, p.cloud ?? doc.cloud]))
  return new Map(
    doc.components.map((component) => {
      const product = productOf(component)
      const regions = (where.get(component.id) ?? []).map((p) => {
        const region = regionOf(p, places)
        return region === null ? doc.cloud : cloudOfRegion.get(region)
      })
      const clouds = cloudsOf(doc, regions)
      const names = product ? product.def?.services : Object.hasOwn(TYPE_SERVICES, component.type) ? TYPE_SERVICES[component.type] : undefined
      const services = clouds.flatMap((cloud) => (names?.[cloud] ? [{ ...names[cloud], cloud }] : []))
      // A service that one cloud sells is what it is, whatever the design says.
      const own = product?.def?.cloud
      if (own && services.length === 0) services.push({ ...product.def!.services[own]!, cloud: own })
      return [component.id, { product, services, without: product?.def ? clouds.filter((c) => !names?.[c]) : [], label: labelOf(product, services) }]
    }),
  )
}

function labelOf(product: ComponentProduct | null, services: readonly CloudService[]): string | null {
  const names = [...new Set(services.map((service) => service.name))]
  if (product && !names.some((name) => name.includes(product.name))) names.unshift(product.name)
  return names.length > 0 ? names.join(' · ') : null
}
