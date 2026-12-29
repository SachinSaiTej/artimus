import { describe, expect, it } from 'vitest'
import { InMemoryRepository } from '../src/persistence/in-memory-repository'
import { existingFor, updateFromImport } from '../src/persistence/reimport'
import { buildProjectGraph } from '../src/project/project-graph'
import { boxColors, NEUTRAL } from '../src/project/colors'
import { facingSides, visibleGraph } from '../src/project/visible-graph'
import { withNeighbours } from '../src/editor/neighbours'
import { documentToGraph } from '../src/editor/aal-mapping'
import { loadSampleProject } from '../src/app/sample-project'
import { readFlows, type AalDocument } from '@artimus/aal-spec'

const docs = (await loadSampleProject()) as AalDocument[]
const shop = docs.map((aal) => ({ id: aal.system.name.replace('-service', ''), name: aal.system.name, aal }))
const graph = buildProjectGraph(shop)
const except = (...shown: string[]) => new Set(shop.map((s) => s.id).filter((id) => !shown.includes(id)))

describe('the selected services', () => {
  it('shows only what they exchange with each other', () => {
    const { nodes, edges } = visibleGraph(graph, except('order', 'payment'), false)
    expect(nodes.map((n) => n.id).sort()).toEqual(['service:order', 'service:payment', 'topic:order.cancelled', 'topic:payment.completed', 'topic:payment.failed'])
    expect(edges).toHaveLength(6)
  })
  it('names everyone else they talk to, on request', () => {
    const { nodes, edges } = visibleGraph(graph, except('catalog'), true)
    expect(nodes.map((n) => [n.id, n.kind === 'service' && n.faded])).toEqual([['service:catalog', false], ['service:inventory', true], ['service:order', true], ['topic:stock.changed', false]])
    expect(edges.find((e) => e.kind === 'call')!.labels).toEqual(['GET /api/products/{sku}'])
  })
  it('every line has both its boxes', () => {
    for (const neighbours of [true, false]) for (const s of shop) {
      const { nodes, edges } = visibleGraph(graph, except(s.id, 'order'), neighbours)
      const ids = new Set(nodes.map((n) => n.id))
      expect(edges.filter((e) => !ids.has(e.from) || !ids.has(e.to))).toEqual([])
    }
  })
  it('draws lines from the side that faces the other box', () => {
    const box = (x: number, y: number) => ({ position: { x, y }, width: 100, height: 50 })
    expect(facingSides(box(0, 0), box(0, 100))).toEqual({ sourceHandle: 'from-bottom', targetHandle: 'to-top' })
    expect(facingSides(box(0, 100), box(0, 0))).toEqual({ sourceHandle: 'from-top', targetHandle: 'to-bottom' })
    expect(facingSides(box(0, 0), box(200, 10))).toEqual({ sourceHandle: 'from-right', targetHandle: 'to-left' })
  })
})

describe('colours', () => {
  const colors = boxColors(graph)
  it('gives every service its own, and its topics the same', () => {
    expect(new Set(shop.map((s) => colors.get(`service:${s.id}`))).size).toBe(6)
    expect(colors.get('topic:order.placed')).toBe(colors.get('service:order'))
    expect(colors.get('topic:payment.failed')).toBe(colors.get('service:payment'))
  })
  it('stays neutral for what no single service sends', () => {
    expect(colors.get('outside:carrier')).toBe(NEUTRAL)
    const alone = buildProjectGraph(shop.filter((s) => s.id === 'payment'))
    expect(boxColors(alone).get('topic:order.cancelled')).toBe(NEUTRAL)
  })
})

describe('neighbours in the editor', () => {
  it('light up with the API that involves them', () => {
    const doc = shop.find((s) => s.id === 'order')!.aal
    const flow = readFlows(doc).find((f) => f.name === 'consume payment.failed')!
    const { nodes, edges } = withNeighbours(documentToGraph(doc), { graph, service: 'order', doc, flow, open: () => {} })
    const ghosts = nodes.filter((n) => n.data.neighbour?.lines)
    expect(ghosts.map((n) => [n.data.name, n.data.path])).toEqual([['fulfillment-service', 'off'], ['inventory-service', 'on'], ['notification-service', 'on'], ['payment-service', 'on']])
    expect(nodes.filter((n) => n.data.neighbour && !n.data.neighbour.lines).map((n) => n.data.name)).toEqual(['catalog-service'])
    const ids = new Set(nodes.map((n) => n.id))
    expect(edges.every((e) => ids.has(e.source) && ids.has(e.target))).toBe(true)
  })
})

describe('importing a service again', () => {
  it('keeps a renamed component and its position, after a snapshot', async () => {
    const repo = new InMemoryRepository()
    const project = await repo.createProject({ name: 'P' })
    const fresh = shop[0]!.aal
    const renamed = { ...fresh, components: fresh.components.map((c, i) => (i === 0 ? { ...c, name: 'My name', position: { x: 7, y: 9 } } : c)) }
    const existing = await repo.createArchitecture({ projectId: project.id, name: 'Any title', aal: renamed })
    expect(existingFor([existing], fresh)?.id).toBe(existing.id)
    await updateFromImport(repo, existing, fresh)
    const after = (await repo.getArchitecture(existing.id))!
    expect(after.aal.components[0]).toMatchObject({ name: 'My name', position: { x: 7, y: 9 } })
    expect((await repo.listVersions(existing.id)).map((v) => [v.label, v.aal])).toEqual([['Before re-import', renamed]])
  })
})
