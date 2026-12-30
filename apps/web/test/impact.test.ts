import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { createComponent, createEmptyAalDocument, type AalDocument } from '@artimus/aal-spec'
import { codeOf } from '../src/code/code-graph'
import { impactOf, type Impact } from '../src/project/impact'
import { buildProjectGraph, type ServiceInput } from '../src/project/project-graph'

const EXAMPLES = path.resolve(import.meta.dirname, '../../../examples/from-code')
const read = (file: string) => JSON.parse(readFileSync(path.join(EXAMPLES, file), 'utf8')) as AalDocument
const shop: ServiceInput[] = readdirSync(path.join(EXAMPLES, 'retail-shop')).map((file) => {
  const aal = read(`retail-shop/${file}`)
  return { id: aal.system.name.replace('-service', ''), name: aal.system.name, aal }
})
const graph = buildProjectGraph(shop)
const doc = (service: string) => shop.find((s) => s.id === service)!.aal
const affected = (i: Impact | null, service: string) => i!.flows.filter((f) => f.service === service && !f.later).map((f) => f.flow.name).sort()
const method = (service: string, component: string, unit: string, name: string) => {
  const u = codeOf(doc(service), component)!.units.find((x) => x.name === unit)!
  return { service, component, unit: u.id, method: u.methods.find((m) => m.name === name)!.id }
}

describe('what a change affects', () => {
  it('finds the callers of a service in other services', () => {
    const i = impactOf(shop, graph, { service: 'catalog', component: 'catalog-service' })
    expect(affected(i, 'order')).toContain('POST /api/orders')
    expect(i!.flows.find((f) => f.service === 'order' && f.flow.name === 'POST /api/orders')!.why).toMatch(/^calls GET \/.* of catalog-service$/)
  })
  it('treats another service drawn in a design as that service', () => {
    const from = (service: string, component: string) => impactOf(shop, graph, { service, component })!.flows.map((f) => `${f.service} ${f.flow.name}`).sort()
    expect(from('order', 'catalog-service')).toEqual(from('catalog', 'catalog-service'))
  })
  it('lists only the APIs and jobs that use a database, and who gets their messages', () => {
    const i = impactOf(shop, graph, { service: 'catalog', component: 'catalog-cache' })!
    const all = graph.services.find((s) => s.id === 'catalog')!.flows
    expect(affected(i, 'catalog')).toEqual(all.filter((f) => f.steps.some((s) => s.to === 'catalog-cache')).map((f) => f.name).sort())
    expect(i.flows.find((f) => f.flow.name === 'consume stock.changed')!.later).toBe(true)
    expect([...i.components]).not.toContain('catalog-db')
    expect([...i.connections].length).toBeGreaterThan(0)
  })
  it('goes back from a method through its callers to the API', () => {
    const i = impactOf(shop, graph, method('order', 'order-service', 'OrderService', 'place'))!
    expect(i.title).toBe('OrderService.place()')
    expect(i.methods.map((m) => `${m.unit.name}.${m.method.name}`)).toContain('OrderController.place')
    expect(affected(i, 'order')).toContain('POST /api/orders')
    expect(affected(i, 'order')).not.toContain('GET /api/orders/{id}')
    expect(i.flows.find((f) => f.service === 'inventory')!.why).toBe('receives order.placed from order-service')
  })
  it('a class counts wherever it is named as a type', () => {
    const units = codeOf(doc('order'), 'order-service')!.units
    const place = units.find((u) => u.name === 'OrderService')!.methods.find((m) => m.name === 'place')!
    expect(place.params[0]!.type).toBe('OrderController.NewOrder')
    const request = units.find((u) => u.name === 'NewOrder')
    expect(affected(impactOf(shop, graph, { service: 'order', component: 'order-service', unit: request!.id }), 'order')).toContain('POST /api/orders')
  })
  it('crosses services inside one design', () => {
    const one = [{ id: 'shop', name: 'shop', aal: read('shop.aal.json') }]
    const i = impactOf(one, buildProjectGraph(one), { service: 'shop', component: 'payments-mysql' })!
    expect(i.flows.length).toBeGreaterThan(0)
    expect(i.components.has('payments')).toBe(true)
  })
  it('follows the connections of a hand-drawn design, but not to the other senders of a queue', () => {
    const d = createEmptyAalDocument({ id: 's', name: 'S' })
    const add = (id: string, type: string) => d.components.push({ ...createComponent(type, { x: 0, y: 0 }, id, []), name: id })
    const link = (from: string, to: string, type: 'synchronous' | 'asynchronous' = 'synchronous') => d.connections.push({ id: `${from}>${to}`, from, to, type, config: {}, metadata: {} })
    add('users', 'client'); add('api', 'service'); add('other', 'service'); add('db', 'relational_database'); add('queue', 'message_queue'); add('worker', 'worker')
    link('users', 'api'); link('api', 'db'); link('api', 'queue', 'asynchronous'); link('other', 'queue', 'asynchronous'); link('queue', 'worker', 'asynchronous')
    const inputs = [{ id: 'a', name: 'A', aal: d }]
    const parts = (component: string) => impactOf(inputs, buildProjectGraph(inputs), { service: 'a', component })!.parts.sort()
    expect(parts('db')).toEqual(['api', 'queue', 'users', 'worker'])
    expect(parts('worker')).toEqual([])
    expect(parts('queue')).toEqual(['api', 'other', 'users', 'worker'])
  })
  it('is empty for something that is gone', () => {
    expect(impactOf(shop, graph, { service: 'order', component: 'nope' })).toBeNull()
    expect(impactOf(shop, graph, { service: 'order', component: 'order-service', unit: 'nope' })).toBeNull()
  })
})
