import { describe, it, expect } from 'vitest'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { applyCommand, validateAalDocument, type AalDocument } from '@artimus/aal-spec'
import { simulateScenario } from '@artimus/simulation-engine'
import { ingestDirectory } from '../src/index'

const V1 = `services:
  api:
    build: ./api
    ports: ["8080:8080"]
    depends_on: [db, cache]
  db:
    image: postgres:16
  cache:
    image: redis:7
`
// v2: cache removed, worker added, db image swapped, api moved down two lines.
const V2 = `# comment
# another comment
services:
  api:
    build: ./api
    ports: ["8080:8080"]
    depends_on: [db]
  db:
    image: mongo:8
  worker:
    build: ./worker
    depends_on: [db]
`

function repo(compose: string): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'artimus-merge-'))
  writeFileSync(path.join(dir, 'compose.yaml'), compose)
  return dir
}

function edit(doc: AalDocument): AalDocument {
  const result = applyCommand(doc, {
    op: 'batch',
    commands: [
      { op: 'updateComponent', id: 'api', patch: { name: 'Orders API', config: { capacityRps: 750 } } },
      { op: 'moveComponent', id: 'api', position: { x: 1234, y: 567 } },
      { op: 'updateComponent', id: 'db', patch: { type: 'nosql_database' } },
      {
        op: 'addComponent',
        component: { id: 'notes', type: 'service', name: 'Hand-drawn', position: { x: 0, y: 400 }, config: {}, metadata: {} },
      },
      { op: 'connect', connection: { id: 'mine', from: 'notes', to: 'db', type: 'synchronous', config: {}, metadata: {} } },
      { op: 'updateScenario', id: 'ingested-baseline', patch: { name: 'Peak', workload: { entryComponentId: 'users', arrivalRatePerSec: 250 } } },
    ],
  })
  if (!result.ok) throw new Error(JSON.stringify(result.issues))
  return result.doc
}

const byId = (doc: AalDocument, id: string) => doc.components.find((c) => c.id === id)!
const ingest = (c: { metadata: Record<string, unknown> }) => (c.metadata.ingest ?? {}) as { stale?: boolean; detectedType?: string; key?: string }

describe('re-ingest merge', () => {
  it('keeps manual edits, adds new detections, and marks vanished ones stale without deleting', async () => {
    const dir = repo(V1)
    const first = await ingestDirectory(dir)
    const edited = edit(first.doc)

    writeFileSync(path.join(dir, 'compose.yaml'), V2)
    const { doc, report } = await ingestDirectory(dir, { previous: edited })
    const m = report.merge!

    // Manual edits win.
    expect(byId(doc, 'api')).toMatchObject({ name: 'Orders API', position: { x: 1234, y: 567 } })
    expect(byId(doc, 'api').config.capacityRps).toBe(750)
    expect(byId(doc, 'db').type).toBe('nosql_database')
    expect(byId(doc, 'notes').name).toBe('Hand-drawn')
    expect(doc.connections.find((k) => k.id === 'mine')).toBeDefined()
    expect(doc.scenarios).toHaveLength(1)
    expect(doc.scenarios[0]).toMatchObject({ name: 'Peak', workload: { arrivalRatePerSec: 250 } })

    // Provenance refreshed (api moved from line 2 to line 4).
    expect((byId(doc, 'api').metadata.source as { line: number }).line).toBe(4)

    // Type conflict recorded, user's type kept: the user said nosql, the source now says mongo → nosql too.
    expect(m.typeConflicts).toEqual([])
    expect(byId(doc, 'db').metadata.provider).toBe('mongo:8')

    // New detection added, placed to the right of everything that existed.
    expect(m.added).toEqual(['worker'])
    const maxExistingX = Math.max(...edited.components.map((c) => c.position.x))
    expect(byId(doc, 'worker').position.x).toBeGreaterThan(maxExistingX)
    expect(doc.connections.some((k) => k.from === 'worker' && k.to === 'db')).toBe(true)

    // Vanished: stale, not deleted, with a warning; its connection is stale too.
    expect(ingest(byId(doc, 'cache')).stale).toBe(true)
    const apiToCache = doc.connections.find((k) => k.from === 'api' && k.to === 'cache')!
    expect(ingest(apiToCache).stale).toBe(true)
    expect(m.stale.sort()).toEqual([apiToCache.id, 'cache'].sort())
    const warnings = validateAalDocument(doc).filter((i) => i.code === 'INGEST_STALE')
    expect(warnings.map((w) => w.entityIds[0]).sort()).toEqual([apiToCache.id, 'cache'].sort())

    // Still valid and simulates.
    expect(validateAalDocument(doc).filter((i) => i.severity === 'error')).toEqual([])
    expect(simulateScenario(doc, doc.scenarios[0]!).summary.throughputRps).toBeGreaterThan(0)

    // The change report comes from diffDocuments.
    expect(m.diff.added.filter((r) => r.kind === 'component').map((r) => r.id)).toEqual(['worker'])
    expect(m.diff.removed).toEqual([])
  })

  it('records a type conflict when the source disagrees with a hand-edited type', async () => {
    const dir = repo(V1)
    const first = await ingestDirectory(dir)
    const edited = applyCommand(first.doc, { op: 'updateComponent', id: 'cache', patch: { type: 'nosql_database' } })
    if (!edited.ok) throw new Error('edit failed')
    const { doc, report } = await ingestDirectory(dir, { previous: edited.doc })
    expect(byId(doc, 'cache').type).toBe('nosql_database')
    expect(ingest(byId(doc, 'cache')).detectedType).toBe('cache')
    expect(report.merge!.typeConflicts).toEqual([{ id: 'cache', kept: 'nosql_database', detected: 'cache' }])
  })

  it('revives a stale entity when it reappears, and is idempotent', async () => {
    const dir = repo(V1)
    const first = await ingestDirectory(dir)
    writeFileSync(path.join(dir, 'compose.yaml'), V2)
    const second = await ingestDirectory(dir, { previous: first.doc })
    expect(ingest(byId(second.doc, 'cache')).stale).toBe(true)

    writeFileSync(path.join(dir, 'compose.yaml'), V1)
    const third = await ingestDirectory(dir, { previous: second.doc })
    expect(ingest(byId(third.doc, 'cache')).stale).toBeUndefined()
    expect(third.report.merge!.revived).toContain('cache')
    const apiToCache = third.doc.connections.find((k) => k.from === 'api' && k.to === 'cache')!
    expect(ingest(apiToCache).stale).toBeUndefined()
    expect(validateAalDocument(third.doc).filter((i) => i.code === 'INGEST_STALE')).toEqual([
      expect.objectContaining({ entityIds: ['worker'] }), // worker vanished in v1
      expect.objectContaining({ entityIds: [third.doc.connections.find((k) => k.from === 'worker')!.id] }),
    ])

    const again = await ingestDirectory(dir, { previous: third.doc })
    expect(again.doc).toEqual(third.doc)
    expect(again.report.merge!.added).toEqual([])
  })
})
