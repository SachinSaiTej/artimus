import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { applyCommand, createComponent, type AalCommand, type AalDocument } from '@artimus/aal-spec'
import { acceptAll, driftOf } from '../src/drift'

const fresh = JSON.parse(readFileSync(path.resolve(import.meta.dirname, '../../../examples/from-code/shop.aal.json'), 'utf8')) as AalDocument
const changed = (...commands: AalCommand[]): AalDocument => {
  const result = applyCommand(fresh, { op: 'batch', commands })
  if (!result.ok) throw new Error(JSON.stringify(result.issues))
  return result.doc
}
const brief = (doc: AalDocument, code = fresh) => driftOf(doc, code).items.map((i) => `${i.kind} ${i.title}`)

describe('design and code apart', () => {
  it('finds nothing right after reading the code', () => {
    expect(driftOf(fresh, fresh)).toEqual({ items: [], matched: 7 })
  })
  it('ignores what the code cannot say: names, positions, numbers', () => {
    expect(brief(changed({ op: 'updateComponent', id: 'orders', patch: { name: 'Order API', config: { capacityRps: 9 } } }, { op: 'moveComponent', id: 'orders', position: { x: 1, y: 2 } }))).toEqual([])
  })
  it('names what is only in the code, and adds it back with its connections', () => {
    const doc = changed({ op: 'removeComponent', id: 'orders-db' })
    expect(brief(doc)).toEqual(['onlyCode orders-db', 'different APIs, jobs, and classes'])
    const next = applyCommand(doc, { op: 'batch', commands: driftOf(doc, fresh).items[0]!.commands })
    expect(next.ok && next.doc.connections.some((k) => k.from === 'orders' && k.to === 'orders-db')).toBe(true)
    expect(brief(next.doc)).toEqual([])
  })
  it('names what is only in the design', () => {
    const cache = createComponent('cache', { x: 0, y: 0 }, 'hand', [])
    const doc = changed({ op: 'addComponent', component: cache }, { op: 'connect', connection: { id: 'k', from: 'orders', to: 'hand', type: 'synchronous', config: {}, metadata: {} } }, { op: 'connect', connection: { id: 'k2', from: 'payments', to: 'orders-db', type: 'synchronous', config: {}, metadata: {} } })
    const { items } = driftOf(doc, fresh)
    expect(items.map((i) => `${i.kind} ${i.title}: ${i.detail}`)).toEqual([`onlyDesign ${cache.name}: Cache. Added by hand.`, 'onlyDesign payments → orders-db: Connection. Added by hand.'])
    expect(brief(applyCommand(doc, { op: 'batch', commands: items.flatMap((i) => i.commands) }).doc)).toEqual([])
  })
  it('names another product, but not one that nobody chose', () => {
    const chosen = driftOf(changed({ op: 'updateComponent', id: 'orders-db', patch: { product: 'oracle' } }), fresh).items
    expect(chosen.map((i) => i.detail)).toEqual([expect.stringMatching(/^The design says oracle, the code says (PostgreSQL|MySQL)\.$/)])
    expect(chosen[0]!.commands).toMatchObject([{ patch: { product: expect.stringMatching(/sql/) } }])
  })
  it('names what differs', () => {
    const link = fresh.connections.find((k) => k.from === 'orders' && k.to === 'payments')!
    const doc = changed({ op: 'updateComponent', id: 'orders-db', patch: { type: 'nosql_database' } }, { op: 'updateConnection', id: link.id, patch: { type: 'asynchronous' } })
    const { items } = driftOf(doc, fresh)
    expect(items.map((i) => i.detail)).toEqual(['The design says NoSQL Database, the code says Relational Database.', 'The design says asynchronous, the code says synchronous.'])
    const code: AalDocument = { ...fresh, components: fresh.components.map((c) => (c.id === 'orders' ? { ...c, config: { ...c.config, replicas: 3 } } : c)) }
    expect(driftOf(fresh, code).items.map((i) => i.detail)).toEqual(['replicas: not set in the design, the code says 3.'])
  })
  it('matches a hand-drawn design by name', () => {
    const drawn: AalDocument = { ...fresh, metadata: {}, components: fresh.components.map((c) => ({ ...c, id: `my-${c.id}`, name: c.name.toUpperCase(), metadata: {} })), connections: fresh.connections.map((k) => ({ ...k, from: `my-${k.from}`, to: `my-${k.to}`, metadata: {} })) }
    expect(brief(drawn)).toEqual(['different APIs, jobs, and classes'])
  })
  it('accepts everything of one kind, also connections between two new parts', () => {
    const doc = changed({ op: 'removeComponent', id: 'payments' }, { op: 'removeComponent', id: 'payments-mysql' })
    const next = applyCommand(doc, { op: 'batch', commands: acceptAll(doc, fresh, 'onlyCode') })
    expect(next.ok && next.doc.connections.length).toBe(fresh.connections.length)
    expect(driftOf(next.doc, fresh).items).toEqual([])
  })
  it('tells when the file is about something else', () => {
    const other: AalDocument = { ...fresh, components: [createComponent('cache', { x: 0, y: 0 }, 'x', [])], connections: [], metadata: {} }
    expect(driftOf(other, fresh).matched).toBe(0)
  })
})
