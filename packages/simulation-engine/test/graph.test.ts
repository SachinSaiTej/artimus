import { describe, it, expect } from 'vitest'
import {
  createEmptyAalDocument,
  type AalComponent,
  type AalConnection,
  type AalDocument,
} from '@artimus/aal-spec'
import { buildGraph, topologicalOrder } from '../src/index'

function comp(id: string): AalComponent {
  return { id, type: 'service', name: id, position: { x: 0, y: 0 }, config: {}, metadata: {} }
}
function conn(id: string, from: string, to: string): AalConnection {
  return { id, from, to, type: 'synchronous', config: {}, metadata: {} }
}
function doc(components: AalComponent[], connections: AalConnection[]): AalDocument {
  return { ...createEmptyAalDocument({ id: 's', name: 'S' }), components, connections }
}

describe('buildGraph', () => {
  it('builds outgoing adjacency and flags dangling edges', () => {
    const g = buildGraph(doc([comp('a'), comp('b')], [conn('e1', 'a', 'b'), conn('e2', 'a', 'x')]))
    expect(g.outgoing.get('a')).toHaveLength(1)
    expect(g.outgoing.get('b')).toHaveLength(0)
    expect(g.warnings.map((w) => w.code)).toEqual(['DANGLING_CONNECTION'])
  })
})

describe('topologicalOrder', () => {
  it('orders dependencies before dependents', () => {
    const g = buildGraph(doc([comp('a'), comp('b'), comp('c')], [conn('e1', 'a', 'b'), conn('e2', 'b', 'c')]))
    const { order, backEdges } = topologicalOrder(g, 'a')
    expect(order).toEqual(['a', 'b', 'c'])
    expect(backEdges.size).toBe(0)
  })

  it('detects back-edges on a cycle', () => {
    const g = buildGraph(doc([comp('a'), comp('b')], [conn('e1', 'a', 'b'), conn('e2', 'b', 'a')]))
    const { backEdges } = topologicalOrder(g, 'a')
    expect(backEdges.has('e2')).toBe(true)
  })

  it('only visits nodes reachable from the entry', () => {
    const g = buildGraph(doc([comp('a'), comp('b'), comp('island')], [conn('e1', 'a', 'b')]))
    const { order } = topologicalOrder(g, 'a')
    expect(order).toEqual(['a', 'b'])
    expect(order).not.toContain('island')
  })
})
