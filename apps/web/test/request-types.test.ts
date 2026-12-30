import { readFileSync } from 'node:fs'
import { parseAalDocument, readFlows, type AalDocument } from '@artimus/aal-spec'
import { simulateWorkload, simulateStochastic } from '@artimus/simulation-engine'
import { describe, expect, it } from 'vitest'
import { connectionsOf, nextShare, reachableConnections, shareOf, typePath } from '../src/editor/request-types'
import { findFixes } from '../src/editor/try-fixes'

const open = (file: string): AalDocument => {
  const parsed = parseAalDocument(JSON.parse(readFileSync(new URL(`../../../examples/${file}`, import.meta.url), 'utf8')))
  if (!parsed.ok) throw new Error(file)
  return parsed.document
}
const type = (id: string, share: number, connectionIds: string[] = []) => ({ id, name: id, share, connectionIds })

describe('request types', () => {
  it('take the path of an API from the code, with the client in front', () => {
    const doc = open('from-code/retail-shop/order-service.aal.json')
    const flows = readFlows(doc)
    const place = flows.find((f) => f.name === 'POST /api/orders')!
    const names = (ids: string[]) => ids.map((id) => doc.connections.find((c) => c.id === id)!).map((c) => [c.from, c.to].map((x) => doc.components.find((k) => k.id === x)!.name).join(' > '))
    const path = names(connectionsOf(doc, place, flows))
    expect(path).toEqual(expect.arrayContaining(['order-service > order-db', 'order-service > Kafka', 'order-service > catalog-service']))
    expect(path.some((p) => p.endsWith('> order-service') && !p.startsWith('Kafka'))).toBe(true)
    expect(path.length).toBeLessThan(doc.connections.length)
  })

  it('follow a message to where the same design handles it', () => {
    const base = open('from-code/retail-shop/order-service.aal.json')
    const kafka = base.components.find((c) => c.type === 'event_stream')!.id
    const place = readFlows(base).find((f) => f.name === 'POST /api/orders')!
    const flows = [place, { id: 'm', kind: 'message' as const, name: 'consume order.placed', entry: place.entry, steps: [], gaps: [] }]
    const back = base.connections.find((c) => c.from === kafka && c.to === place.entry)!.id
    expect(connectionsOf(base, place, [place])).not.toContain(back)
    expect(connectionsOf(base, place, flows)).toContain(back)
  })

  it('list connections from the entry, once each, even in a cycle', () => {
    const doc = open('from-code/retail-shop/order-service.aal.json')
    const entry = doc.components.find((c) => c.type === 'client')!.id
    const listed = reachableConnections(doc, entry).map((c) => c.id)
    expect(new Set(listed).size).toBe(listed.length)
    expect(reachableConnections(doc, null)).toEqual([])
  })

  it('shares are weights', () => {
    const types = [type('a', 90), type('b', 30)]
    expect(shareOf(types[1]!, types)).toBe(0.25)
    expect([nextShare([]), nextShare(types), shareOf(type('x', 0), [type('x', 0)])]).toEqual([100, 60, 0])
    const doc = open('notes-app.aal.json')
    expect(typePath(doc, type('t', 1, [doc.connections[0]!.id])).components).toEqual(new Set([doc.connections[0]!.from, doc.connections[0]!.to]))
  })
})

describe('trying fixes', () => {
  const doc = open('ecommerce-checkout.aal.json')
  const entry = doc.components.find((c) => c.type === 'client')!.id
  const workload = { entryComponentId: entry, arrivalRatePerSec: 6000 }

  it('gives the same answer twice, and each one really helps', async () => {
    const result = simulateWorkload(doc, workload)
    const first = await findFixes(doc, workload, result, {}).promise
    expect(first.best.length).toBeGreaterThan(0)
    expect(first.best.every((t) => t.outcome.served > first.before.served || (t.outcome.latencyMs ?? Infinity) < (first.before.latencyMs ?? Infinity))).toBe(true)
    expect(await findFixes(doc, workload, result, {}).promise).toEqual(first)
  })

  it('uses the same seed and failures in stochastic mode, and stops when cancelled', async () => {
    const small = { ...workload, arrivalRatePerSec: 1500 }
    const options = { seed: 4, durationSeconds: 6, maxEvents: 60_000 }
    const result = simulateStochastic(doc, small, options)
    const search = findFixes(doc, small, result, options)
    expect((await search.promise).before.served).toBe(result.summary.completedRequests / result.summary.offeredRequests)
    const stopped = findFixes(doc, small, result, options)
    stopped.cancel()
    if ((await search.promise).tried > 3) await expect(stopped.promise).rejects.toThrow('cancelled')
  })
})
