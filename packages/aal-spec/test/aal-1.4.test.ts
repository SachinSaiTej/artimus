import { describe, expect, it } from 'vitest'
import { applyCommand, checkAalDocument, diffDocuments, parseAalDocument, placements, type AalCommand, type AalDocument } from '../src/index'

const base = {
  aalVersion: '1.4', system: { id: 's', name: 'S' },
  components: [{ id: 'api', type: 'service', name: 'API', config: { replicas: 2 } }, { id: 'db', type: 'relational_database', name: 'DB' }],
  connections: [{ id: 'k', from: 'api', to: 'db' }],
  groups: [
    { id: 'eu', name: 'Europe', kind: 'region', componentIds: ['api', 'db'], position: { x: 0, y: 0 }, size: { width: 600, height: 400 } },
    { id: 'a', name: 'Zone A', kind: 'zone', parentId: 'eu', componentIds: ['api'] },
    { id: 'b', name: 'Zone B', kind: 'zone', parentId: 'eu', componentIds: ['api'] },
    { id: 'team', name: 'Checkout team', componentIds: ['api'] },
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
const where = (doc: AalDocument, id: string) => (placements(doc).get(id) ?? []).map((p) => p.id)

describe('AAL 1.4', () => {
  it('keeps places, and a zone counts before its region', () => {
    const doc = open({ network: { betweenZonesMs: 2 } })
    expect(doc.groups).toMatchObject(base.groups)
    expect(doc.network).toEqual({ betweenZonesMs: 2 })
    expect([where(doc, 'api'), where(doc, 'db')]).toEqual([['a', 'b'], ['eu']])
    expect(checkAalDocument(doc)).toEqual([])
  })

  it('places a component without touching logical groups', () => {
    const doc = run(open(), { op: 'placeComponent', id: 'api', groupIds: ['b'] })
    expect(where(doc, 'api')).toEqual(['b'])
    expect(doc.groups.find((g) => g.id === 'team')!.componentIds).toEqual(['api'])
    expect(applyCommand(doc, { op: 'placeComponent', id: 'api', groupIds: ['team'] }).ok).toBe(false)
    expect(where(run(doc, { op: 'duplicateComponents', items: [{ sourceId: 'api', newId: 'api2' }] }), 'api2')).toEqual(['b'])
    expect(where(run(doc, { op: 'removeComponent', id: 'api' }), 'api')).toEqual([])
  })

  it('adds, changes, and removes places; the contents of a removed one stay', () => {
    let doc = run(open(), { op: 'addGroup', group: { id: 'us', name: 'US', kind: 'region', componentIds: [], metadata: {} } })
    doc = run(doc, { op: 'updateGroup', id: 'a', patch: { parentId: 'us', name: 'US A', size: { width: 10, height: 10 } } })
    expect(doc.groups.find((g) => g.id === 'a')).toMatchObject({ parentId: 'us', name: 'US A' })
    doc = run(doc, { op: 'removeGroup', id: 'us' })
    expect('parentId' in doc.groups.find((g) => g.id === 'a')!).toBe(false)
    expect(doc.components).toHaveLength(2)
    expect('network' in run(run(doc, { op: 'setNetwork', network: { betweenRegionsMs: 80 } }), { op: 'setNetwork', network: null })).toBe(false)
  })

  it('names what is wrong', () => {
    const codes = (doc: AalDocument) => checkAalDocument(doc).map((i) => `${i.severity} ${i.code}`)
    expect(codes(run(open(), { op: 'updateComponent', id: 'api', patch: { config: { replicas: 1 } } }))).toEqual(['warning FEWER_COPIES_THAN_PLACES'])
    expect(codes(run(open(), { op: 'updateGroup', id: 'a', patch: { parentId: 'gone' } }))).toEqual(['warning PLACE_BAD_PARENT'])
    expect(applyCommand(open(), { op: 'addGroup', group: { id: 'db', name: 'X', kind: 'zone', componentIds: [], metadata: {} } }).ok).toBe(false)
    expect(parseAalDocument({ ...base, groups: [{ id: 'x', name: 'X', kind: 'planet' }] }).ok).toBe(false)
  })

  it('moving a box is not a change worth listing, but its contents are', () => {
    const before = open()
    expect(diffDocuments(before, run(before, { op: 'updateGroup', id: 'eu', patch: { position: { x: 9, y: 9 } } })).isEmpty).toBe(true)
    expect(diffDocuments(before, run(before, { op: 'placeComponent', id: 'db', groupIds: ['a'] })).changed.map((c) => c.id)).toEqual(['eu', 'a'])
  })
})
