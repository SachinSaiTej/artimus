import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { createComponent, createEmptyAalDocument, type AalDocument, type ConnectionConfig, type ConnectionType } from '@artimus/aal-spec'
import { simulateWorkload } from '@artimus/simulation-engine'
import { buildProjectGraph, type ServiceInput } from '../src/project/project-graph'
import { ALL_REQUESTS, busiestEntry, entryPoints, simulateProject } from '../src/project/project-simulation'

const SHOP = path.resolve(import.meta.dirname, '../../../examples/from-code/retail-shop')
const shop: ServiceInput[] = readdirSync(SHOP).map((file) => {
  const aal = JSON.parse(readFileSync(path.join(SHOP, file), 'utf8')) as AalDocument
  return { id: aal.system.name.replace('-service', ''), name: aal.system.name, aal }
})
const graph = buildProjectGraph(shop)
const flowId = (service: string, name: string) => graph.services.find((s) => s.id === service)!.flows.find((f) => f.name === name)!.id
const orders = (ratePerSec: number) => ({ service: 'order', flow: flowId('order', 'POST /api/orders'), ratePerSec })

function drawn(name: string, components: [string, string, number?][], links: [string, string, ConnectionType?, ConnectionConfig?][]): ServiceInput {
  const aal = createEmptyAalDocument({ id: name, name })
  aal.components = components.map(([id, type, capacityRps]) => ({ ...createComponent(type, { x: 0, y: 0 }, id, []), name: id, config: { capacityRps: capacityRps ?? 100, processingLatencyMs: 10 } }))
  aal.connections = links.map(([from, to, type, config]) => ({ id: `${from}-${to}`, from, to, type: type ?? 'synchronous', config: config ?? {}, metadata: {} }))
  return { id: name, name, aal }
}

describe('all services together', () => {
  it('an order loads every service it reaches, by calls and by messages', () => {
    const before = JSON.stringify(shop)
    const sim = simulateProject(shop, graph, [orders(100)])
    expect([...sim.services].filter(([, s]) => s.status !== 'idle').map(([id]) => id).sort()).toEqual(['catalog', 'fulfillment', 'inventory', 'notification', 'order', 'payment'])
    expect(sim.topics.get('order.placed')).toBe(100)
    expect(sim.services.get('catalog')!.parts.find((p) => p.metrics.name === 'catalog-service')!.metrics.arrivalRateRps).toBeGreaterThanOrEqual(100)
    // Three things can cancel an order, but each order is cancelled once.
    expect(Math.max(...sim.topics.values())).toBe(100)
    // It comes back to order-service through messages.
    expect(sim.services.get('order')!.parts.find((p) => p.metrics.name === 'order-service')!.metrics.arrivalRateRps).toBeGreaterThan(100)
    expect(sim.entries[0]!.doneMs!).toBeGreaterThan(sim.entries[0]!.latencyMs!)
    expect(sim.shared.map((p) => p.metrics.name).sort()).toContain('Kafka')
    expect(sim.assumed).toBeGreaterThan(5)
    expect(JSON.stringify(shop)).toBe(before)
  })
  it('a service that is down fails its callers, or leaves messages waiting', () => {
    const noCatalog = simulateProject(shop, graph, [orders(100)], new Set(['catalog']))
    expect(noCatalog.entries[0]).toMatchObject({ failure: 'catalog-service is down.', throughputRps: 0 })
    expect(noCatalog.services.get('catalog')!.status).toBe('down')
    // The order is never placed, so nobody hears of it.
    expect(noCatalog.topics.size).toBe(0)
    const noInventory = simulateProject(shop, graph, [orders(100)], new Set(['inventory']))
    expect(noInventory.entries[0]!.failure).toBeUndefined()
    expect(noInventory.waiting).toContainEqual({ topic: 'order.placed', service: 'inventory', ratePerSec: 100 })
    expect(noInventory.services.get('payment')!.parts.some((p) => p.metrics.name === 'payment-service' && p.metrics.arrivalRateRps > 100)).toBe(false)
  })
  it('a message can be set to happen less often', () => {
    const sim = simulateProject(shop, graph, [orders(100)], new Set(), { 'payment.failed': 0.05, 'inventory.rejected': 0.02 })
    expect(sim.topics.get('payment.failed')).toBeCloseTo(5)
    const never = simulateProject(shop, graph, [orders(100)], new Set(), { 'inventory.reserved': 0 })
    expect(never.topics.has('payment.completed')).toBe(false)
    expect(never.services.get('fulfillment')!.status).toBe('idle')
    expect(never.edges.has('topic:inventory.reserved > service:payment')).toBe(false)
  })
  it('several entries add up, and too much traffic shows where it stops', () => {
    const one = simulateProject(shop, graph, [orders(100)])
    const two = simulateProject(shop, graph, [orders(100), orders(100)])
    expect(two.topics.get('order.placed')).toBe(2 * one.topics.get('order.placed')!)
    const flood = simulateProject(shop, graph, [orders(5000)])
    expect(flood.entries[0]!.throughputRps).toBeLessThan(5000)
    expect(flood.entries[0]!.latencyMs).toBeNull()
    expect(flood.services.get('order')!.status).toBe('overloaded')
  })
  it('gives the numbers of the single design for a service on its own', () => {
    const s = drawn('Shop', [['Users', 'client'], ['api', 'service', 200], ['db', 'relational_database', 150], ['q', 'message_queue', 500], ['w', 'worker', 90]], [['Users', 'api'], ['api', 'db', 'synchronous', { callsPerRequest: 1.5 }], ['api', 'q', 'asynchronous'], ['q', 'w', 'asynchronous']])
    const single = simulateWorkload(s.aal, { entryComponentId: 'Users', arrivalRatePerSec: 80 })
    const sim = simulateProject([s], buildProjectGraph([s]), [{ service: 'Shop', flow: ALL_REQUESTS, ratePerSec: 80 }])
    const loads = (m: { componentId: string; arrivalRateRps: number }[]) => Object.fromEntries(m.map((x) => [x.componentId, x.arrivalRateRps]))
    expect(loads(sim.services.get('Shop')!.parts.map((p) => p.metrics))).toEqual(loads(single.components))
    expect(sim.entries[0]!.latencyMs).toBeCloseTo(single.summary.endToEndLatencyMs!, 6)
  })
  it('joins designs drawn by hand, and an optional call may fail', () => {
    const a = drawn('Web', [['front', 'service'], ['Billing', 'service']], [['front', 'Billing', 'synchronous', { callsPerRequest: 0.5 }]])
    const b = drawn('Billing', [['Users', 'client'], ['bill', 'service'], ['bills', 'relational_database']], [['Users', 'bill'], ['bill', 'bills']])
    const g = buildProjectGraph([a, b])
    const traffic = [{ service: 'Web', flow: ALL_REQUESTS, ratePerSec: 60 }]
    expect(simulateProject([a, b], g, traffic).services.get('Billing')!.parts.find((p) => p.metrics.name === 'bills')!.metrics.arrivalRateRps).toBe(30)
    expect(simulateProject([a, b], g, traffic, new Set(['Billing'])).entries[0]!.failure).toBe('Billing is down.')
    a.aal.connections[0]!.config.optional = true
    expect(simulateProject([a, b], g, traffic, new Set(['Billing'])).entries[0]!.failure).toBeUndefined()
  })
  it('ends when services call each other in circles', () => {
    const a = drawn('Alpha', [['x', 'service'], ['Beta', 'service']], [['x', 'Beta']])
    const b = drawn('Beta', [['y', 'service'], ['Alpha', 'service']], [['y', 'Alpha']])
    const sim = simulateProject([a, b], buildProjectGraph([a, b]), [{ service: 'Alpha', flow: ALL_REQUESTS, ratePerSec: 10 }])
    expect(sim.notes.join()).toContain('counted once')
    expect(sim.services.get('Beta')!.status).toBe('ok')
  })
  it('offers APIs as entries and starts with the one that sets off the most', () => {
    expect(entryPoints(shop, graph).find((e) => e.service === 'order')!.flows.map((f) => f.name).sort()).toEqual(['GET /api/orders/{id}', 'POST /api/orders'])
    expect(busiestEntry(shop, graph)).toEqual({ service: 'order', flow: flowId('order', 'POST /api/orders') })
  })
})
