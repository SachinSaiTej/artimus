/**
 * What a library means for the architecture. Matched against import paths
 * (Python and Java) and against dependency names in build files. Adding a
 * library is one line. First match wins, so specific rules come first.
 */
export type LibraryKind =
  | 'store' // database, cache, search, object storage
  | 'broker' // queue or stream
  | 'external' // third-party API
  | 'http' // HTTP client
  | 'grpc'
  | 'web' // serves HTTP
  | 'load-test'

export interface Library {
  id: string
  /** Shown as the component name: `PostgreSQL`, `Kafka`. */
  name: string
  kind: LibraryKind
  /** AAL catalogue type of the thing it talks to. */
  type?: string
  protocol?: string
  /** Import path, lower-cased. */
  module: RegExp
  /** Package / artifact name, lower-cased. */
  artifact: RegExp
  /** Class names that identify it when the import does not. */
  types?: RegExp
  /** Works with several databases; the driver or configuration says which. */
  anyDatabase?: 'sql' | 'any'
  /** Runs inside the process: used only when nothing else is configured. */
  embedded?: boolean
}

const store = (id: string, name: string, type: string, protocol: string, module: RegExp, artifact: RegExp, extra: Partial<Library> = {}): Library => ({ id, name, kind: 'store', type, protocol, module, artifact, ...extra })
const sql = (id: string, name: string, module: RegExp, artifact: RegExp, extra: Partial<Library> = {}): Library => store(id, name, 'relational_database', 'SQL', module, artifact, extra)
const broker = (id: string, name: string, type: string, module: RegExp, artifact: RegExp, extra: Partial<Library> = {}): Library => ({ id, name, kind: 'broker', type, protocol: type === 'event_stream' ? 'stream' : 'queue', module, artifact, ...extra })
const external = (id: string, name: string, module: RegExp, artifact: RegExp): Library => ({ id, name, kind: 'external', type: 'service', protocol: 'HTTPS', module, artifact })
const NEVER = /^$a/

export const LIBRARIES: readonly Library[] = [
  // Databases by driver.
  sql('postgresql', 'PostgreSQL', /^(psycopg2?|asyncpg|aiopg|pg8000|org\.postgresql)(\.|$)/, /^(psycopg2?(-binary)?|asyncpg|aiopg|pg8000|postgresql|r2dbc-postgresql)$/),
  sql('mysql', 'MySQL', /^(pymysql|mysqldb|mysql\.connector|aiomysql|asyncmy|com\.mysql|org\.mariadb)(\.|$)/, /^(pymysql|mysqlclient|mysql-connector-(python|java|j)|aiomysql|asyncmy|mariadb-java-client|r2dbc-mysql)$/),
  sql('sqlserver', 'SQL Server', /^(pymssql|com\.microsoft\.sqlserver)(\.|$)/, /^(pymssql|mssql-jdbc)$/),
  sql('oracle', 'Oracle Database', /^(cx_oracle|oracledb|oracle\.jdbc)(\.|$)/, /^(cx-oracle|oracledb|ojdbc\d*)$/),
  sql('spanner', 'Cloud Spanner', /^(google\.cloud\.spanner|com\.google\.cloud\.spanner)/, /spanner/),
  sql('sqlite', 'SQLite', /^(sqlite3|aiosqlite)(\.|$)/, /^(aiosqlite|sqlite-jdbc)$/, { embedded: true }),
  sql('embedded-sql', 'In-memory database', /^(org\.h2|org\.hsqldb)(\.|$)/, /^(h2|hsqldb|derby)$/, { embedded: true }),
  store('mongodb', 'MongoDB', 'nosql_database', 'MongoDB', /^(pymongo|motor|mongoengine|beanie|odmantic|org\.mongodb|com\.mongodb|org\.springframework\.data\.mongodb)(\.|$)/, /^(pymongo|motor|mongoengine|beanie|odmantic|mongodb-driver.*|spring-boot-starter-data-mongodb(-reactive)?|djongo)$/),
  store('dynamodb', 'DynamoDB', 'nosql_database', 'HTTPS', /^(pynamodb|software\.amazon\.awssdk\.(services|enhanced)\.dynamodb|com\.amazonaws\.services\.dynamodb)/, /^(pynamodb|dynamodb(-enhanced)?|aws-java-sdk-dynamodb)$/),
  store('cassandra', 'Cassandra', 'nosql_database', 'CQL', /^(cassandra|com\.datastax|org\.springframework\.data\.cassandra)(\.|$)/, /^(cassandra-driver|java-driver-core|spring-boot-starter-data-cassandra)$/),
  store('firestore', 'Firestore', 'nosql_database', 'gRPC', /^(google\.cloud\.firestore|firebase_admin\.firestore|com\.google\.cloud\.firestore)/, /firestore/),
  store('neo4j', 'Neo4j', 'nosql_database', 'Bolt', /^(neo4j|neomodel|org\.neo4j|org\.springframework\.data\.neo4j)(\.|$)/, /^(neo4j|neomodel|neo4j-java-driver|spring-boot-starter-data-neo4j)$/),
  // Object mappers: the driver decides which database.
  sql('sql-mapper', 'SQL database', /^(sqlalchemy|sqlmodel|flask_sqlalchemy|databases|tortoise|peewee|aiosql|django\.db|jakarta\.persistence|javax\.persistence|org\.hibernate(?!\.validator)|org\.springframework\.(jdbc|orm|data\.(jpa|jdbc|r2dbc))|java\.sql|javax\.sql|org\.jooq|org\.apache\.ibatis|com\.baomidou\.mybatisplus|io\.quarkus\.hibernate|org\.jdbi)(\.|$)/, /^(sqlalchemy|sqlmodel|flask-sqlalchemy|databases|tortoise-orm|peewee|aiosql|django|spring-boot-starter-(data-)?(jpa|jdbc|r2dbc)|hibernate-core|mybatis.*|jooq|quarkus-hibernate-orm.*|jdbi.*)$/, { anyDatabase: 'sql', types: /^(JdbcTemplate|NamedParameterJdbcTemplate|EntityManager|DataSource|DeclarativeBase)$/ }),
  store('spring-data', 'Database', 'relational_database', 'SQL', /^org\.springframework\.data\.repository(\.|$)/, NEVER, { anyDatabase: 'any' }),
  // Caches, search, files.
  store('redis', 'Redis', 'cache', 'Redis', /^(redis|aioredis|django_redis|flask_redis|redis\.clients\.jedis|io\.lettuce|org\.redisson|org\.springframework\.data\.redis)(\.|$)/, /^(redis|aioredis|django-redis|flask-redis|jedis|lettuce-core|redisson.*|spring-boot-starter-data-redis(-reactive)?)$/),
  store('memcached', 'Memcached', 'cache', 'Memcached', /^(pymemcache|memcache|pylibmc|aiomcache|net\.spy\.memcached)(\.|$)/, /^(pymemcache|python-memcached|pylibmc|aiomcache|spymemcached)$/),
  store('elasticsearch', 'Elasticsearch', 'search_index', 'HTTP', /^(elasticsearch|elasticsearch_dsl|co\.elastic|org\.elasticsearch|org\.springframework\.data\.elasticsearch)(\.|$)/, /^(elasticsearch(-dsl|-java)?|spring-boot-starter-data-elasticsearch)$/),
  store('opensearch', 'OpenSearch', 'search_index', 'HTTP', /^(opensearchpy|org\.opensearch)(\.|$)/, /^opensearch-(py|java)$/),
  store('s3', 'S3', 'object_storage', 'HTTPS', /^(s3fs|minio|io\.minio|software\.amazon\.awssdk\.services\.s3|com\.amazonaws\.services\.s3)(\.|$)/, /^(s3fs|minio|s3|aws-java-sdk-s3)$/),
  store('gcs', 'Cloud Storage', 'object_storage', 'HTTPS', /^(google\.cloud\.storage|com\.google\.cloud\.storage)/, /^google-cloud-storage$/),
  store('azure-blob', 'Azure Blob Storage', 'object_storage', 'HTTPS', /^(azure\.storage\.blob|com\.azure\.storage\.blob)/, /^azure-storage-blob$/),
  // Queues and streams.
  broker('kafka', 'Kafka', 'event_stream', /^(kafka|confluent_kafka|aiokafka|faust|org\.apache\.kafka|org\.springframework\.kafka)(\.|$)/, /^(kafka-python(-ng)?|confluent-kafka|aiokafka|faust(-streaming)?|kafka-clients|kafka-streams|spring-kafka)$/),
  broker('kinesis', 'Kinesis', 'event_stream', /^(software\.amazon\.awssdk\.services\.kinesis|com\.amazonaws\.services\.kinesis)/, /^(kinesis|aws-java-sdk-kinesis)$/),
  broker('pubsub', 'Pub/Sub', 'event_stream', /^(google\.cloud\.pubsub|com\.google\.cloud\.pubsub)/, /^google-cloud-pubsub$/),
  broker('nats', 'NATS', 'event_stream', /^(nats|io\.nats)(\.|$)/, /^(nats-py|jnats)$/),
  broker('rabbitmq', 'RabbitMQ', 'message_queue', /^(pika|aio_pika|kombu|com\.rabbitmq|org\.springframework\.amqp)(\.|$)/, /^(pika|aio-pika|amqp-client|spring-boot-starter-amqp|spring-cloud-starter-bus-amqp)$/),
  broker('sqs', 'SQS', 'message_queue', /^(software\.amazon\.awssdk\.services\.sqs|com\.amazonaws\.services\.sqs|io\.awspring\.cloud\.(messaging|sqs))/, /^(sqs|aws-java-sdk-sqs|spring-cloud-aws-starter-sqs)$/),
  broker('jms', 'JMS queue', 'message_queue', /^(jakarta\.jms|javax\.jms|org\.springframework\.jms|org\.apache\.activemq)(\.|$)/, /^(spring-boot-starter-(activemq|artemis)|activemq-client)$/),
  broker('celery', 'Celery queue', 'message_queue', /^celery(\.|$)/, /^celery$/),
  broker('task-queue', 'Task queue', 'message_queue', /^(rq|dramatiq|huey|arq)(\.|$)/, /^(rq|dramatiq|huey|arq)$/),
  // Third-party APIs.
  external('stripe', 'Stripe', /^(stripe|com\.stripe)(\.|$)/, /^stripe(-java)?$/),
  external('twilio', 'Twilio', /^(twilio|com\.twilio)(\.|$)/, /^twilio$/),
  external('sendgrid', 'SendGrid', /^(sendgrid|com\.sendgrid)(\.|$)/, /^sendgrid(-java)?$/),
  external('openai', 'OpenAI API', /^(openai|langchain_openai|com\.openai|com\.theokanning\.openai|org\.springframework\.ai\.openai)(\.|$)/, /^(openai|langchain-openai|openai-java|spring-ai-(starter-model-)?openai.*)$/),
  external('anthropic', 'Anthropic API', /^(anthropic|langchain_anthropic|com\.anthropic|org\.springframework\.ai\.anthropic)(\.|$)/, /^(anthropic|langchain-anthropic|anthropic-java|spring-ai-(starter-model-)?anthropic.*)$/),
  external('gemini', 'Gemini API', /^(google\.generativeai|google\.genai|langchain_google_genai|vertexai|com\.google\.genai)(\.|$)/, /^(google-generativeai|google-genai|langchain-google-genai|google-cloud-aiplatform)$/),
  external('perplexity', 'Perplexity API', /^(perplexity|langchain_perplexity)(\.|$)/, /^(perplexityai|langchain-perplexity)$/),
  { ...external('ollama', 'Ollama', /^(ollama|langchain_ollama|org\.springframework\.ai\.ollama)(\.|$)/, /^(ollama|langchain-ollama|spring-ai-(starter-model-)?ollama.*)$/), protocol: 'HTTP' },
  // Spring AI hides the vendor; the installed starter names it (see `modelVendor`).
  external('ai-model', 'AI model API', /^org\.springframework\.ai\.(chat|embedding)(\.|$)/, NEVER),
  { ...external('smtp', 'Mail server', /^(smtplib|aiosmtplib|emails|fastapi_mail|flask_mail|jakarta\.mail|javax\.mail|org\.springframework\.mail)(\.|$)/, /^(aiosmtplib|emails|fastapi-mail|flask-mail|spring-boot-starter-mail)$/), protocol: 'SMTP' },
  // Transport.
  { id: 'http-client', name: 'HTTP client', kind: 'http', module: /^(requests|httpx|aiohttp|urllib3?|http\.client|java\.net\.http|okhttp3|org\.apache\.(http|hc)|org\.springframework\.web\.(client|reactive\.function\.client|service)|org\.springframework\.cloud\.(openfeign|netflix\.feign)|feign|retrofit2|org\.springframework\.boot\.web\.client|org\.springframework\.boot\.restclient)(\.|$)/, artifact: NEVER, types: /^(RestTemplate|RestClient|WebClient)$/ },
  { id: 'grpc', name: 'gRPC', kind: 'grpc', module: /^(grpc|io\.grpc|net\.devh\.boot\.grpc)(\.|$)/, artifact: /^(grpcio|grpc-(netty.*|stub|protobuf)|grpc-.*-spring-boot-starter)$/ },
  { id: 'load-test', name: 'Load generator', kind: 'load-test', module: /^(locust|io\.gatling)(\.|$)/, artifact: /^(locust|gatling.*)$/ },
  { id: 'web', name: 'Web framework', kind: 'web', module: /^(fastapi|flask|django|starlette|sanic|tornado|bottle|falcon|litestar|quart|rest_framework|org\.springframework\.(web|boot\.web)|jakarta\.ws\.rs|javax\.ws\.rs|io\.micronaut\.http|io\.javalin|spark\.spark)(\.|$)/, artifact: /^(fastapi|flask|django|starlette|sanic|tornado|spring-boot-starter-web(mvc|flux)?|spring-cloud-starter-(gateway.*|netflix-zuul)|quarkus-rest.*|quarkus-resteasy.*|javalin)$/ },
]

/** AWS services named at run time: `boto3.client("sqs")`. */
export const BOTO3_SERVICES: Readonly<Record<string, string>> = { s3: 's3', sqs: 'sqs', dynamodb: 'dynamodb', kinesis: 'kinesis' }

/** URL schemes that name a product: `postgresql+asyncpg://db/app`. */
const SCHEMES: readonly [RegExp, string][] = [
  [/^(postgres|postgresql)(\+|$)/, 'postgresql'], [/^(mysql|mariadb)(\+|$)/, 'mysql'], [/^(sqlserver|mssql)(\+|$)/, 'sqlserver'], [/^oracle(\+|$)/, 'oracle'],
  [/^mongodb(\+|$)/, 'mongodb'], [/^rediss?$/, 'redis'], [/^amqps?$/, 'rabbitmq'], [/^nats$/, 'nats'],
]

const byId = new Map(LIBRARIES.map((l) => [l.id, l]))
export const libraryById = (id: string): Library => byId.get(id)!

const moduleCache = new Map<string, Library | null>()
export function libraryOfModule(module: string): Library | undefined {
  const key = module.toLowerCase()
  let found = moduleCache.get(key)
  if (found === undefined) moduleCache.set(key, (found = LIBRARIES.find((l) => l.module.test(key)) ?? null))
  return found ?? undefined
}

export function libraryOfArtifact(name: string): Library | undefined {
  const key = name.toLowerCase().replace(/_/g, '-')
  return LIBRARIES.find((l) => l.artifact.test(key))
}

export function libraryOfScheme(scheme: string): Library | undefined {
  const match = SCHEMES.find(([pattern]) => pattern.test(scheme))
  return match ? byId.get(match[1]) : undefined
}

/** Catalogue types a manifest component may have to be the same thing as this library's target. */
export function sameKindOfStore(library: Library, type: string, label: string): boolean {
  if (library.type !== type) return false
  const text = label.toLowerCase()
  const known = LIBRARIES.filter((l) => (l.kind === 'store' || l.kind === 'broker') && l.type === type && !l.anyDatabase && text.includes(l.id.replace('postgresql', 'postgres')))
  return library.anyDatabase !== undefined || known.length === 0 || known.some((l) => l.id === library.id)
}
