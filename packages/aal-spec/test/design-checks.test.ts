import { describe, expect, it } from 'vitest'
import { applyCommand, createComponent, createEmptyAalDocument, readDismissedChecks, runDesignChecks, type AalDocument, type ComponentConfig, type ConnectionConfig, type ConnectionType } from '../src'

function design(components: [string, string, ComponentConfig?][], links: [string, string, ConnectionConfig?, ConnectionType?][]): AalDocument {
  const doc = createEmptyAalDocument({ id: 's', name: 'S' })
  doc.components = components.map(([id, type, config]) => ({ ...createComponent(type, { x: 0, y: 0 }, id, []), name: id, config: config ?? {} }))
  doc.connections = links.map(([from, to, config, type]) => ({ id: `${from}-${to}`, from, to, type: type ?? 'synchronous', config: config ?? {}, metadata: {} }))
  return doc
}
const ids = (doc: AalDocument) => runDesignChecks(doc).map((f) => f.id)

describe('design checks', () => {
  it('warns about a single database, but not when it has a copy', () => {
    expect(ids(design([['db', 'relational_database']], []))).toEqual(['SINGLE_DATABASE:db'])
    expect(ids(design([['db', 'relational_database', { replicas: 2 }]], []))).toEqual([])
    expect(ids(design([['a', 'nosql_database'], ['b', 'nosql_database']], [['a', 'b', {}, 'replication']]))).toEqual([])
    expect(ids(design([['c', 'cache']], []))).toEqual([])
  })
  it('warns about calls without a timeout, not about messages or users', () => {
    const doc = design([['u', 'client'], ['a', 'service'], ['b', 'service'], ['q', 'message_queue']], [['u', 'a'], ['a', 'b'], ['a', 'q', {}, 'asynchronous']])
    expect(ids(doc)).toEqual(['NO_TIMEOUT:a-b'])
    doc.connections[1]!.config.timeoutMs = 500
    expect(ids(doc)).toEqual([])
  })
  it('counts stacked retries', () => {
    const doc = design([['g', 'api_gateway'], ['a', 'service'], ['b', 'service']], [['g', 'a', { retries: 2 }], ['a', 'b', { retries: 3, timeoutMs: 1 }]])
    expect(runDesignChecks(doc)).toMatchObject([{ rule: 'STACKED_RETRIES', message: 'g → a → b: one request can become 12 calls.' }])
  })
  it('warns about shared and exposed databases', () => {
    const doc = design([['u', 'client'], ['a', 'service'], ['b', 'service'], ['w', 'worker'], ['db', 'relational_database', { replicas: 2 }]], [['a', 'db', { timeoutMs: 1 }], ['b', 'db', { timeoutMs: 1 }], ['w', 'db', { timeoutMs: 1 }], ['u', 'db']])
    expect(runDesignChecks(doc).map((f) => f.message)).toEqual(['db is used by a, b.', 'db is called without a service in between.'])
  })
  it('warns when all copies share a zone', () => {
    const doc = design([['a', 'service', { replicas: 3 }]], [])
    const zone = (id: string, componentIds: string[]) => ({ id, name: id, kind: 'zone' as const, componentIds, metadata: {} })
    doc.groups = [zone('z1', ['a']), zone('z2', [])]
    expect(ids(doc)).toEqual(['ONE_ZONE:a'])
    doc.groups = [zone('z1', ['a']), zone('z2', ['a'])]
    expect(ids(doc)).toEqual([])
  })
  it('keeps dismissals in the design and ignores malformed ones', () => {
    const doc = design([['db', 'relational_database']], [])
    const result = applyCommand(doc, { op: 'updateMetadata', patch: { dismissedChecks: [{ id: 'SINGLE_DATABASE:db', reason: 'Only a test' }, 4, { id: '' }] } })
    expect(result.ok && readDismissedChecks(result.doc)).toEqual([{ id: 'SINGLE_DATABASE:db', reason: 'Only a test' }])
    expect(doc.metadata).toEqual({})
    const gone = applyCommand(result.doc, { op: 'updateMetadata', patch: { dismissedChecks: null } })
    expect(gone.doc.metadata).toEqual({})
    expect(readDismissedChecks({ ...doc, metadata: { dismissedChecks: 'x' } })).toEqual([])
  })
})
