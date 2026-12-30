import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { readFlows, type AalDocument } from '@artimus/aal-spec'
import { parseHash, toEditor, toProject } from '@/app/router'
import { levelPath, outOf, type CodeLocation } from '@/code/location'
import { codeOf, codeServices, indexOf, serviceView, signature, unitView } from '@/code/code-graph'
import { buildSequence, type SequenceSource } from '@/code/sequence'
import { cleanFolder, editorLink, suggestFolder } from '@/code/source-path'
import { buildProjectGraph } from '@/project/project-graph'

const SHOP = path.resolve(import.meta.dirname, '../../../examples/from-code/retail-shop')
const shop: SequenceSource[] = readdirSync(SHOP).filter((f) => f.endsWith('.aal.json')).map((f) => {
  const aal = JSON.parse(readFileSync(path.join(SHOP, f), 'utf8')) as AalDocument
  return { id: aal.system.name, name: aal.system.name, aal }
})
const serviceOf = (name: string) => {
  const { aal } = shop.find((s) => s.id === name)!
  return codeOf(aal, name)!
}
const flowOf = (name: string, flow: string) => readFlows(shop.find((s) => s.id === name)!.aal).find((f) => f.name === flow)!

describe('places in the code', () => {
  const places: CodeLocation[] = [
    { view: 'code', architecture: 'a 1', component: 'orders' },
    { view: 'code', architecture: 'a', component: 'orders', unit: 'app/main.py' },
    { view: 'code', architecture: 'a', component: 'orders', unit: 'Order (src/a b.java)', method: 'Order.find~2' },
    { view: 'sequence', architecture: 'a', flow: 'orders GET /orders/{id}?x=50%' },
  ]
  it.each(places)('are kept in the address: %o', (code) => {
    expect(parseHash(toEditor('a', code))).toEqual({ name: 'editor', architectureId: 'a', code })
    expect(parseHash(toProject('p', code))).toEqual({ name: 'project', projectId: 'p', code })
  })
  it('zoom out one level at a time, to the diagram', () => {
    const seen: string[] = []
    for (let at: CodeLocation | null = places[2]!; at; at = outOf(at)) seen.push(levelPath(at))
    // A method is chosen inside the class view, so it is not a level of its own.
    expect(seen).toHaveLength(3)
    expect(seen[0]).toBe(seen[1])
    expect(seen[2]).toBe('/code/a/orders')
    expect(outOf(places[3]!)).toBeNull()
  })
  it('refuses addresses it does not know', () => {
    for (const hash of ['#/architectures/a/nowhere/x/y', '#/architectures/a/code/x', '#/architectures/a/code/%E0%A4%A/y', '#/projects/p/code/a/b/c/d/e']) expect(parseHash(hash)).toEqual({ name: 'dashboard' })
  })
})

describe('a service from the inside', () => {
  const index = indexOf(serviceOf('order-service'))
  const at = (id: string, showMinor = false) => serviceView(index, showMinor).nodes.find((n) => n.id === id)!

  it('puts classes in the order the work goes, without data classes and configuration', () => {
    const { nodes, edges, hidden } = serviceView(index, false)
    expect(at('unit:OrderController').x).toBeLessThan(at('unit:OrderService').x)
    expect(at('unit:OrderService').x).toBeLessThan(at('unit:OrderRepository').x)
    expect(at('unit:OrderRepository').x).toBeLessThan(at('system:order-db').x)
    expect(nodes.filter((n) => n.kind === 'title').map((n) => n.title)).toEqual(['Entry points', 'Business logic', 'Data access', 'Outside calls', 'Outside this service'])
    expect(edges.map((e) => `${e.from} ${e.to}`)).toContain('unit:OrderRepository system:order-db')
    expect(edges.map((e) => `${e.from} ${e.to}`)).not.toContain('unit:OrderService system:order-db')
    expect(hidden).toBeGreaterThan(5)
    const all = serviceView(index, true).nodes
    expect(all.filter((n) => n.kind === 'unit')).toHaveLength(index.units.size)
  })

  it('never puts two boxes on top of each other', () => {
    for (const service of shop.flatMap((s) => codeServices(s.aal))) {
      const known = indexOf(service)
      for (const { nodes } of [serviceView(known, true), ...service.units.map((u) => unitView(known, u, true))])
        for (const [i, a] of nodes.entries()) for (const b of nodes.slice(i + 1)) expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y, `${a.id} ${b.id}`).toBe(true)
    }
  })

  it('shows who calls a class and what it calls, method by method', () => {
    const { nodes, edges } = unitView(index, index.units.get('OrderService')!, false)
    expect(nodes.map((n) => n.id)).toEqual(expect.arrayContaining(['caller:OrderController', 'caller:OrderJobs', 'caller:OrderListeners', 'callee:unit:OrderRepository', 'callee:unit:OrderEvents']))
    expect(edges).toContainEqual(expect.objectContaining({ from: 'caller:OrderController', toMethod: 'OrderService.place' }))
    expect(signature(index.methods.get('OrderService.place')!.method)).toMatch(/^place\(request: [\w.]+\): Order$/)
  })
})

describe('a sequence of calls', () => {
  const graph = buildProjectGraph(shop)
  const place = buildSequence(shop, graph, 'order-service', flowOf('order-service', 'POST /api/orders'), false)
  const text = place.messages.map((m) => {
    const name = (id: string) => place.participants.find((p) => p.id === id)!.name
    return `${name(m.from)} > ${name(m.to)}: ${m.label}`
  })

  it('goes through the classes in order, into other services, and to those that listen', () => {
    expect(text.slice(0, 3)).toEqual(['Caller > OrderController: POST /api/orders', 'OrderController > OrderService: place()', 'OrderService > CatalogClient: getProduct()'])
    expect(text).toContain('CatalogClient > main.py: GET /api/products/{sku}')
    expect(text).toContain('OrderRepository > order-db: save')
    expect(text).toContain('OrderEvents > Kafka: publish order.placed')
    expect(new Set(place.participants.map((p) => p.architecture).filter(Boolean)).size).toBe(6)
    // Listeners start after the caller is done.
    const done = text.indexOf('OrderEvents > Kafka: publish order.placed')
    expect(text.findIndex((t) => t.startsWith('Kafka > '))).toBeGreaterThan(done)
    expect(place.participants.filter((p) => p.name === 'Kafka')).toHaveLength(1)
    // The columns of one service are side by side.
    const services = place.participants.flatMap((p) => p.architecture ?? [])
    expect(services.filter((id, i) => id !== services[i - 1])).toHaveLength(6)
    expect(place.cut).toBe(false)
  })

  it('stays in one service when the others are not there', () => {
    const alone = shop.filter((s) => s.id === 'order-service')
    const { participants } = buildSequence(alone, buildProjectGraph(alone), 'order-service', flowOf('order-service', 'POST /api/orders'), false)
    expect(participants.map((p) => p.name)).toContain('catalog-service')
    expect(participants.some((p) => p.architecture && p.architecture !== 'order-service')).toBe(false)
  })

  it('ends for every API and job of the examples', () => {
    for (const s of shop) for (const flow of readFlows(s.aal)) expect(buildSequence(shop, graph, s.id, flow, true).messages.length, `${s.id} ${flow.name}`).toBeGreaterThan(0)
  })
})

describe('opening a file in VS Code', () => {
  it('builds the link from the folder and the file', () => {
    expect(editorLink('/work/my shop', 'app/main.py', 12)).toBe('vscode://file/work/my%20shop/app/main.py:12')
    expect(editorLink('C:/work', 'app/main.py')).toBe('vscode://file/C:/work/app/main.py')
  })
  it('refuses files outside the folder', () => {
    for (const file of ['../../etc/passwd', '/etc/passwd', 'a/../../b', 'C:/x', '..\\x']) expect(editorLink('/work', file, 1)).toBeUndefined()
  })
  it('takes full paths only, and suggests the folder next door', () => {
    expect(cleanFolder(' "/work/shop/" ')).toBe('/work/shop')
    expect(cleanFolder('C:\\work\\shop\\')).toBe('C:/work/shop')
    expect(cleanFolder('~/shop')).toBeUndefined()
    expect(suggestFolder({ a: { folder: '/work/order-service', name: 'order-service' } }, 'payment-service')).toBe('/work/payment-service')
    expect(suggestFolder({}, 'x')).toBe('')
  })
})
