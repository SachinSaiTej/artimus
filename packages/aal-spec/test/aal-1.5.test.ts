import { describe, expect, it } from 'vitest'
import { applyCommand, checkAalDocument, diffDocuments, getComponentTypeDef, parseAalDocument, PRODUCTS, productOf, technologies, type AalCommand, type AalDocument } from '../src/index'

const base = {
  aalVersion: '1.5', system: { id: 's', name: 'S' }, cloud: 'aws',
  components: [
    { id: 'bus', type: 'message_queue', product: 'kafka', name: 'Bus' },
    { id: 'db', type: 'relational_database', name: 'DB', config: { standby: { regionId: 'us', switchSeconds: 30 } } },
    { id: 'q', type: 'message_queue', product: 'rabbitmq', name: 'Jobs' },
  ],
  connections: [{ id: 'k1', from: 'bus', to: 'db' }, { id: 'k2', from: 'q', to: 'db' }],
  groups: [
    { id: 'eu', name: 'Europe', kind: 'region', componentIds: ['db'] },
    { id: 'us', name: 'US', kind: 'region', cloud: 'gcp', componentIds: ['q'] },
  ],
}
const open = (extra: object = {}): AalDocument => {
  const parsed = parseAalDocument({ ...base, ...extra })
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors))
  return parsed.document
}
const run = (doc: AalDocument, command: AalCommand) => {
  const result = applyCommand(doc, command)
  if (!result.ok) throw new Error(result.issues[0]!.message)
  return result.doc
}
const label = (doc: AalDocument, id: string) => technologies(doc).get(id)!.label
const codes = (doc: AalDocument) => checkAalDocument(doc).map((i) => `${i.severity} ${i.code}`)

describe('AAL 1.5', () => {
  it('keeps products, clouds, and standby copies', () => {
    const doc = open()
    expect(doc).toMatchObject({ cloud: 'aws', components: [{ product: 'kafka' }, { config: { standby: { regionId: 'us', switchSeconds: 30 } } }, {}] })
    expect(codes(doc)).toEqual([])
    expect(parseAalDocument({ ...base, cloud: 'ibm' }).ok).toBe(false)
  })

  it('changes and clears them', () => {
    let doc = run(open(), { op: 'updateComponent', id: 'bus', patch: { product: 'nats' } })
    doc = run(doc, { op: 'updateGroup', id: 'us', patch: { cloud: 'azure' } })
    expect(diffDocuments(open(), run(doc, { op: 'setCloud', cloud: 'azure' })).changed.flatMap((c) => c.fieldPaths.map((f) => f.path))).toEqual(['cloud', 'product', 'cloud'])
    doc = run(doc, { op: 'batch', commands: [{ op: 'setCloud', cloud: null }, { op: 'updateComponent', id: 'bus', patch: { product: null } }, { op: 'updateGroup', id: 'us', patch: { cloud: null } }] })
    expect(['cloud' in doc, 'product' in doc.components[0]!, 'cloud' in doc.groups[1]!]).toEqual([false, false, false])
  })

  it('a standby copy goes with its region, and one that cannot help is named', () => {
    expect(run(open(), { op: 'removeGroup', id: 'us' }).components[1]!.config).not.toHaveProperty('standby')
    const standby = (regionId: string) => run(open(), { op: 'updateComponent', id: 'db', patch: { config: { standby: { regionId } } } })
    expect(codes(standby('gone'))).toEqual(['warning STANDBY_BAD_REGION'])
    expect(codes(standby('eu'))).toEqual(['warning STANDBY_BAD_REGION'])
    expect(codes(run(open(), { op: 'placeComponent', id: 'db', groupIds: [] }))).toEqual(['warning STANDBY_BAD_REGION'])
  })
})

describe('products', () => {
  it('names the service of the cloud a component runs on', () => {
    const doc = open()
    expect(label(doc, 'bus')).toBe('Kafka · Amazon MSK')
    expect(label(doc, 'db')).toBe('Amazon RDS')
    expect(technologies(doc).get('q')).toMatchObject({ label: 'RabbitMQ', services: [], without: ['gcp'] })
    const both = run(doc, { op: 'placeComponent', id: 'db', groupIds: ['eu', 'us'] })
    expect(label(both, 'db')).toBe('Amazon RDS · Cloud SQL')
    expect(label(open({ cloud: undefined, groups: [] }), 'db')).toBeNull()
  })

  it('a service that one cloud sells keeps its name on another', () => {
    const doc = run(open(), { op: 'updateComponent', id: 'q', patch: { product: 'sqs' } })
    expect(technologies(doc).get('q')).toMatchObject({ label: 'Amazon SQS', without: ['gcp'] })
  })

  it('recognises products in imported code; a choice counts first', () => {
    const of = (type: string, provider: unknown, product?: string) => productOf({ type, metadata: { provider }, ...(product ? { product } : {}) })
    expect(of('event_stream', 'apache/kafka:3.8.0')).toMatchObject({ id: 'kafka', source: 'recognised' })
    expect(['postgres:16-alpine', 'bitnami/postgresql:15', 'mysql:8.4'].map((p) => of('relational_database', p)?.id)).toEqual(['postgresql', 'postgresql', 'mysql'])
    expect(of('nosql_database', 'aws_dynamodb_table')?.id).toBe('dynamodb')
    expect(of('cache', 'redis:7', 'valkey')).toMatchObject({ id: 'valkey', source: 'chosen' })
    expect(of('service', 'postgres-exporter')).toBeNull()
    expect(of('cache', { toString: 'x' })).toBeNull()
    expect(of('cache', undefined, 'my-own')).toMatchObject({ name: 'my-own' })
  })

  it('every product has known types, short advice, and its own cloud among its services', () => {
    expect(new Set(PRODUCTS.map((p) => p.id)).size).toBe(PRODUCTS.length)
    for (const p of PRODUCTS) {
      expect(p.types.every((t) => getComponentTypeDef(t)), p.id).toBe(true)
      expect(p.when.length, p.id).toBeLessThan(110)
      if (p.cloud) expect(Object.keys(p.services), p.id).toEqual([p.cloud])
    }
  })
})
