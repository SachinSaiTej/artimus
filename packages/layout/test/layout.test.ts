import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { createEmptyAalDocument, parseAalDocument, type AalComponent, type AalConnection, type AalDocument } from '@artimus/aal-spec'
import { computeLayout, layoutDocument, DEFAULT_NODE_SIZE } from '../src/index'

const comp = (id: string): AalComponent => ({ id, type: 'service', name: id, position: { x: 0, y: 0 }, config: {}, metadata: {} })
const conn = (from: string, to: string): AalConnection => ({ id: `${from}-${to}`, from, to, type: 'synchronous', config: {}, metadata: {} })
const doc = (components: AalComponent[], connections: AalConnection[]): AalDocument => ({
  ...createEmptyAalDocument({ id: 's', name: 'S' }),
  components,
  connections,
})

function overlaps(a: { x: number; y: number }, b: { x: number; y: number }, w = DEFAULT_NODE_SIZE.width, h = DEFAULT_NODE_SIZE.height) {
  return a.x < b.x + w && b.x < a.x + w && a.y < b.y + h && b.y < a.y + h
}

describe('computeLayout', () => {
  it('places each dependency to the right of its caller', async () => {
    const d = doc([comp('client'), comp('api'), comp('db'), comp('cache')], [conn('client', 'api'), conn('api', 'db'), conn('api', 'cache')])
    const p = await computeLayout(d)
    expect(p.api!.x).toBeGreaterThan(p.client!.x)
    expect(p.db!.x).toBeGreaterThan(p.api!.x)
    expect(p.cache!.x).toBe(p.db!.x) // same layer
    expect(p.cache!.y).not.toBe(p.db!.y)
  })

  it('never overlaps nodes, including disconnected ones', async () => {
    const d = doc([comp('a'), comp('b'), comp('c'), comp('lonely'), comp('d')], [conn('a', 'b'), conn('a', 'c'), conn('c', 'd')])
    const p = await computeLayout(d)
    const ids = Object.keys(p)
    expect(ids.sort()).toEqual(['a', 'b', 'c', 'd', 'lonely'])
    for (let i = 0; i < ids.length; i++)
      for (let j = i + 1; j < ids.length; j++) expect(overlaps(p[ids[i]!]!, p[ids[j]!]!), `${ids[i]} vs ${ids[j]}`).toBe(false)
  })

  it('is deterministic and handles cycles, self-loops, and dangling connections', async () => {
    const d = doc([comp('a'), comp('b'), comp('c')], [conn('a', 'b'), conn('b', 'c'), conn('c', 'a'), conn('b', 'b'), conn('a', 'ghost')])
    expect(await computeLayout(d)).toEqual(await computeLayout(d))
    expect(Object.keys(await computeLayout(d))).toHaveLength(3)
  })

  it('honours node sizes and an origin', async () => {
    const d = doc([comp('a'), comp('b')], [conn('a', 'b')])
    const p = await computeLayout(d, { sizes: { a: { width: 400, height: 56 } }, origin: { x: 100, y: 50 }, layerSpacing: 90 })
    expect(p.a).toEqual({ x: 100, y: 50 })
    expect(p.b!.x).toBe(100 + 400 + 90)
  })

  it('returns nothing for an empty document', async () => {
    expect(await computeLayout(doc([], []))).toEqual({})
  })
})

describe('layoutDocument', () => {
  it('repositions every bundled template without overlaps and leaves the input untouched', async () => {
    const dir = path.resolve(import.meta.dirname, '../../../examples/templates')
    const raw = JSON.parse(readFileSync(path.join(dir, 'video-streaming.aal.json'), 'utf8'))
    const parsed = parseAalDocument(raw)
    if (!parsed.ok) throw new Error('fixture invalid')
    const before = JSON.stringify(parsed.document)
    const laidOut = await layoutDocument(parsed.document)
    expect(JSON.stringify(parsed.document)).toBe(before)
    expect(laidOut.components.map((c) => c.id)).toEqual(parsed.document.components.map((c) => c.id))
    const ps = laidOut.components.map((c) => c.position)
    for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) expect(overlaps(ps[i]!, ps[j]!)).toBe(false)
  })
})
