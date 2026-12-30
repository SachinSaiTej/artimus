import { describe, expect, it } from 'vitest'
import { applyCommand, parseAalDocument, placements, type AalDocument } from '@artimus/aal-spec'
import { applyNodePositions, documentToGraph, type ComponentNode } from '@/editor/aal-mapping'
import { contentsOf, layoutBoxes, placeCommands, standsIn, togglePlace, withPlaceBadges } from '@/editor/places'
import { placesOf } from '@artimus/aal-spec'

const parsed = parseAalDocument({
  aalVersion: '1.4', system: { id: 's', name: 'S' },
  components: [
    { id: 'api', type: 'service', name: 'API', position: { x: 60, y: 100 }, config: { replicas: 2 } },
    { id: 'db', type: 'relational_database', name: 'DB', position: { x: 60, y: 420 } },
    { id: 'user', type: 'client', name: 'User', position: { x: -400, y: 100 } },
  ],
  groups: [
    { id: 'eu', name: 'Europe', kind: 'region', componentIds: ['db'], position: { x: 0, y: 0 }, size: { width: 800, height: 500 } },
    { id: 'a', name: 'Zone A', kind: 'zone', parentId: 'eu', componentIds: ['api'], position: { x: 20, y: 50 }, size: { width: 300, height: 300 } },
    { id: 'b', name: 'Zone B', kind: 'zone', parentId: 'eu', componentIds: [], position: { x: 400, y: 50 }, size: { width: 300, height: 300 } },
    { id: 'team', name: 'Team', componentIds: ['api'] },
  ],
})
if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors))
const doc = parsed.document
const { nodes } = documentToGraph(doc)
const move = (list: ComponentNode[], id: string, x: number, y: number) => list.map((n) => (n.id === id ? { ...n, position: { x, y } } : n))
const after = (d: AalDocument, from: ComponentNode[], to: ComponentNode[]) => {
  const result = applyCommand(d, { op: 'batch', commands: placeCommands(d, from, to) })
  if (!result.ok) throw new Error(result.issues[0]!.message)
  return result.doc
}
const where = (d: AalDocument, id: string) => (placements(d).get(id) ?? []).map((p) => p.id)

describe('regions and zones on the canvas', () => {
  it('draws a box per place, and never one for a logical group', () => {
    expect(nodes.filter((n) => n.type === 'place').map((n) => n.id)).toEqual(['eu', 'a', 'b'])
    expect(standsIn(nodes.find((n) => n.id === 'api')!, nodes)).toBe('a')
    expect(standsIn(nodes.find((n) => n.id === 'db')!, nodes)).toBe('eu')
    expect([...contentsOf('eu', nodes)].sort()).toEqual(['a', 'api', 'b', 'db'])
  })

  it('dragging a component changes where it runs', () => {
    expect(where(after(doc, nodes, move(nodes, 'api', 450, 100)), 'api')).toEqual(['b'])
    expect(where(after(doc, nodes, move(nodes, 'api', 100, 440)), 'api')).toEqual(['eu'])
    expect(where(after(doc, nodes, move(nodes, 'api', -400, 300)), 'api')).toEqual([])
    expect(where(after(doc, nodes, move(nodes, 'user', 60, 200)), 'user')).toEqual(['a'])
    expect(placeCommands(doc, nodes, move(nodes, 'api', 70, 120))).toEqual([])
  })

  it('a component in several zones keeps them while it stays in the region', () => {
    const both = applyCommand(doc, { op: 'placeComponent', id: 'api', groupIds: ['a', 'b'] })
    if (!both.ok) throw new Error('rejected')
    expect(where(after(both.doc, nodes, move(nodes, 'api', 450, 100)), 'api')).toEqual(['a', 'b'])
    expect(where(after(both.doc, nodes, move(nodes, 'api', 100, 440)), 'api')).toEqual(['a', 'b'])
    expect(where(after(both.doc, nodes, move(nodes, 'api', -400, 300)), 'api')).toEqual([])
    const badge = (d: AalDocument) => withPlaceBadges(nodes, d).find((n) => n.id === 'api')!.data.runsIn?.label
    expect([badge(both.doc), badge(doc)]).toEqual(['2 zones', undefined])
    expect(layoutBoxes(both.doc, nodes).map((b) => b.componentIds)).toEqual([['db'], ['api'], []])
    expect(layoutBoxes(both.doc, move(nodes, 'api', -400, 300)).map((b) => b.componentIds)).toEqual([['db', 'api'], [], []])
  })

  it('a zone dragged out of its region leaves it', () => {
    const moved = after(doc, nodes, move(nodes, 'b', 2000, 0))
    expect(moved.groups.find((g) => g.id === 'b')!.parentId).toBeUndefined()
  })

  it('ticking a zone replaces its region, and the other way round', () => {
    const places = placesOf(doc)
    expect(togglePlace(places, ['eu'], 'a')).toEqual(['a'])
    expect(togglePlace(places, ['a'], 'b')).toEqual(['a', 'b'])
    expect(togglePlace(places, ['a', 'b'], 'eu')).toEqual(['eu'])
    expect(togglePlace(places, ['a', 'b'], 'a')).toEqual(['b'])
  })

  it('saves the place and size of boxes', () => {
    const resized = nodes.map((n) => (n.id === 'a' ? { ...n, position: { x: 5, y: 6 }, width: 333, height: 222 } : n))
    const saved = applyNodePositions(doc, resized)
    expect(saved.groups.find((g) => g.id === 'a')).toMatchObject({ position: { x: 5, y: 6 }, size: { width: 333, height: 222 } })
    expect(saved.groups.find((g) => g.id === 'team')).toEqual(doc.groups.find((g) => g.id === 'team'))
  })
})
