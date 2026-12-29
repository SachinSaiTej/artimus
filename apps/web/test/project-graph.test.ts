import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { createComponent, createEmptyAalDocument, type AalDocument } from '@artimus/aal-spec'
import { buildProjectGraph, findApi, neighboursOf, projectPath, referencedService, type ProjectGraph, type ServiceInput } from '../src/project/project-graph'

const SHOP = path.resolve(import.meta.dirname, '../../../examples/from-code/retail-shop')
const shop: ServiceInput[] = readdirSync(SHOP).map((file) => {
  const aal = JSON.parse(readFileSync(path.join(SHOP, file), 'utf8')) as AalDocument
  return { id: aal.system.name.replace('-service', ''), name: aal.system.name, aal }
})
const graph = buildProjectGraph(shop)
const ends = (g: ProjectGraph) => Object.fromEntries(g.topics.map((t) => [t.name, `${[...new Set(t.publishers.map((e) => e.service))].sort()} > ${[...new Set(t.consumers.map((e) => e.service))].sort()}`]))
const flow = (g: ProjectGraph, service: string, name: string) => g.services.find((s) => s.id === service)!.flows.find((f) => f.name === name)!

describe('the sample shop as one project', () => {
  it('joins publishers and consumers by topic', () => {
    expect(ends(graph)).toEqual({
      'inventory.rejected': 'inventory > order',
      'inventory.reserved': 'inventory > payment',
      'order.cancelled': 'order > inventory,notification,payment',
      'order.paid': 'order > fulfillment',
      'order.placed': 'order > inventory,notification',
      'payment.completed': 'payment > order',
      'payment.failed': 'payment > order',
      'shipment.dispatched': 'fulfillment > notification,order',
      'stock.changed': 'inventory > catalog',
    })
    expect(graph.topics.every((t) => t.broker === 'Kafka')).toBe(true)
  })
  it('joins API calls to the API they reach', () => {
    expect(graph.calls.map((c) => `${c.from} > ${c.to}: ${c.flow?.name}`).sort()).toEqual(['fulfillment > order: GET /api/orders/{id}', 'order > catalog: GET /api/products/{sku}'])
  })
  it('keeps databases inside their service and draws the broker as topics', () => {
    expect(graph.services.find((s) => s.id === 'order')!.parts.map((p) => p.name)).toEqual(['order-service timers', 'order-db', 'order-service'])
  })
  it('lists outside companies as not connected, and nothing else', () => {
    expect(graph.unmatched.map((u) => u.title).sort()).toEqual(['Mail server', 'card-processor', 'carrier'])
    expect(graph.outside.map((o) => o.name).sort()).toEqual(['Mail server', 'card-processor', 'carrier'])
  })
  it('follows an order through every service', () => {
    const placed = projectPath(graph, 'order', flow(graph, 'order', 'POST /api/orders'))
    expect(placed.stages[0]).toMatchObject({ service: 'order' })
    expect([...new Set(placed.stages.map((s) => s.service))].sort()).toEqual(['catalog', 'fulfillment', 'inventory', 'notification', 'order', 'payment'])
    expect(placed.stages.find((s) => s.flow.name === 'consume inventory.reserved')!.via).toEqual({ service: 'inventory', label: 'inventory.reserved', kind: 'topic' })
    expect(placed.edges.has('service:payment > outside:cardprocessor')).toBe(true)
    // A path that stays inside one service.
    expect([...projectPath(graph, 'payment', flow(graph, 'payment', 'GET /api/payments/{orderId}')).nodes]).toEqual(['service:payment'])
  })
  it('names the services around one service', () => {
    expect(neighboursOf(graph, 'order').map((n) => [n.service, n.consumes.length, n.publishes.length, n.calls.length])).toEqual([
      ['fulfillment', 1, 1, 1], ['inventory', 2, 1, 0], ['notification', 2, 0, 0], ['payment', 1, 2, 0],
    ])
    expect(referencedService(graph, 'order', 'catalog-service')).toBe('catalog')
  })
})

describe('what does not match', () => {
  const without = (id: string) => shop.filter((s) => s.id !== id)
  it('is listed, and can be linked by hand', () => {
    const renamed = shop.map((s) => (s.id === 'catalog' ? { ...s, name: 'products', aal: { ...s.aal, system: { ...s.aal.system, name: 'products' }, components: s.aal.components.map((c) => ({ ...c, name: c.name.replace('catalog-service', 'products') })) } } : s))
    const before = buildProjectGraph(renamed)
    const missing = before.unmatched.find((u) => u.title === 'catalog-service')!
    expect(missing).toMatchObject({ linkable: true, detail: 'Used by order-service. No service in this project has this name.' })
    const after = buildProjectGraph(renamed, { [missing.key]: 'catalog' })
    expect(after.unmatched.some((u) => u.title === 'catalog-service')).toBe(false)
    expect(after.linked).toEqual([{ key: missing.key, title: 'catalog-service', service: 'catalog' }])
    expect(after.calls.some((c) => c.from === 'order' && c.to === 'catalog' && c.flow)).toBe(true)
  })
  it('names a topic without a consumer, and a link to a deleted service is ignored', () => {
    const g = buildProjectGraph(without('fulfillment'), { 'topic:consumers:order.paid': 'gone' })
    expect(g.unmatched.find((u) => u.title === 'order.paid')!.detail).toBe('No service in this project consumes this topic.')
    expect(buildProjectGraph(without('fulfillment'), { 'topic:consumers:order.paid': 'payment' }).topics.find((t) => t.name === 'order.paid')!.consumers).toEqual([{ service: 'payment', linked: true }])
  })
  it('does not choose between two services with the same name', () => {
    const g = buildProjectGraph([...shop, { ...shop.find((s) => s.id === 'catalog')!, id: 'catalog2' }])
    expect(g.calls.some((c) => c.from === 'order')).toBe(false)
    expect(g.unmatched.find((u) => u.title === 'catalog-service')!.detail).toContain('both answer to this name')
  })
  it('says when the other service has no such API', () => {
    const changed = shop.map((s) => (s.id === 'catalog' ? { ...s, aal: { ...s.aal, metadata: { flows: (s.aal.metadata.flows as { name: string }[]).filter((f) => f.name !== 'GET /api/products/{sku}') } } } : s))
    expect(buildProjectGraph(changed).unmatched.find((u) => u.title === 'GET /api/products/{sku}')).toMatchObject({ linkable: false, detail: 'order-service calls this on catalog-service, which has no such API.' })
  })
})

describe('matching an API', () => {
  const flows = shop.find((s) => s.id === 'order')!.aal.metadata.flows as Parameters<typeof findApi>[0]
  it('needs the same method and shape, and prefers literals', () => {
    expect(findApi(flows, 'GET /api/orders/{}')?.name).toBe('GET /api/orders/{id}')
    expect(findApi(flows, 'DELETE /api/orders/{}')).toBeUndefined()
    expect(findApi(flows, 'GET /api/orders/{}/items')).toBeUndefined()
    const both = [{ ...flows[1]!, name: 'GET /o/{id}', path: '/o/{id}' }, { ...flows[1]!, name: 'GET /o/mine', path: '/o/mine' }]
    expect(findApi(both, 'GET /o/mine')?.name).toBe('GET /o/mine')
  })
})

describe('hand-drawn designs in a project', () => {
  const connection = (from: string, to: string) => ({ id: `${from}-${to}`, from, to, type: 'synchronous' as const, protocol: 'HTTP', config: {}, metadata: {} })
  const drawing = (name: string, others: string[]): ServiceInput => {
    const components = [name, ...others].map((n, i) => ({ ...createComponent('service', { x: i, y: 0 }, n, []), id: n, name: n }))
    return { id: name, name, aal: { ...createEmptyAalDocument({ id: name, name }), components, connections: others.map((o) => connection(name, o)) } }
  }
  it('treats a box named after another service as that service, and other boxes as its own', () => {
    const g = buildProjectGraph([drawing('Checkout', ['Payment Service', 'Fraud check']), drawing('Payment', [])])
    expect(g.calls).toEqual([{ from: 'Checkout', to: 'Payment', label: 'HTTP' }])
    expect(g.unmatched).toEqual([])
    expect(g.services[0]!.parts.map((p) => p.name)).toEqual(['Checkout', 'Fraud check'])
  })
})
