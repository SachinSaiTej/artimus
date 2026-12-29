import { describe, it, expect } from 'vitest'
import { createComponent, createEmptyAalDocument, type AalDocument } from '@artimus/aal-spec'
import {
  applyNodePositions,
  componentToNode,
  connectionToEdge,
  documentToGraph,
  edgeVisualForType,
} from '@/editor/aal-mapping'

function docWith(components: AalDocument['components'], connections: AalDocument['connections']) {
  return { ...createEmptyAalDocument({ id: 'sys', name: 'Sys' }), components, connections }
}

describe('aal-mapping', () => {
  it('documentToGraph maps components→nodes and connections→edges', () => {
    const doc = docWith(
      [createComponent('service', { x: 1, y: 2 }, 'c1', [])],
      [
        {
          id: 'e1',
          from: 'c1',
          to: 'c1',
          type: 'synchronous',
          config: {},
          metadata: {},
        },
      ],
    )
    const graph = documentToGraph(doc)
    expect(graph.nodes).toHaveLength(1)
    expect(graph.nodes[0]!.id).toBe('c1')
    expect(graph.nodes[0]!.position).toEqual({ x: 1, y: 2 })
    expect(graph.edges).toHaveLength(1)
    expect(graph.edges[0]).toMatchObject({ id: 'e1', source: 'c1', target: 'c1' })
  })

  it('makeComponent tolerates unknown types (open language)', () => {
    const c = createComponent('quantum_widget', { x: 0, y: 0 }, 'c1', [])
    expect(c.name).toBe('quantum_widget')
    expect(c.config).toEqual({})
  })

  it('applyNodePositions folds node positions back but preserves other fields', () => {
    const doc = docWith([createComponent('cache', { x: 0, y: 0 }, 'c1', [])], [])
    const node = { ...componentToNode(doc.components[0]!), position: { x: 99, y: 42 } }
    const next = applyNodePositions(doc, [node])
    expect(next.components[0]!.position).toEqual({ x: 99, y: 42 })
    expect(next.components[0]!.config.capacityRps).toBe(50000) // cache default preserved
    expect(next.components[0]!.name).toBe('Cache')
  })

  it('applyNodePositions ignores nodes with no matching component', () => {
    const doc = docWith([createComponent('cache', { x: 5, y: 5 }, 'c1', [])], [])
    const stray = { ...componentToNode(doc.components[0]!), id: 'ghost', position: { x: 1, y: 1 } }
    const next = applyNodePositions(doc, [stray])
    expect(next.components).toHaveLength(1)
    expect(next.components[0]!.position).toEqual({ x: 5, y: 5 })
  })

  it('edgeVisualForType encodes connection semantics', () => {
    expect(edgeVisualForType('asynchronous').animated).toBe(true)
    expect((edgeVisualForType('asynchronous').style as { strokeDasharray?: string }).strokeDasharray).toBeTruthy()
    expect(edgeVisualForType('replication').animated).toBeUndefined()
    expect(edgeVisualForType('synchronous').animated).toBeUndefined()
    expect(edgeVisualForType('synchronous').markerEnd).toBeTruthy()
  })

  it('connectionToEdge carries the type styling', () => {
    const edge = connectionToEdge({
      id: 'e1',
      from: 'a',
      to: 'b',
      type: 'asynchronous',
      config: {},
      metadata: {},
    })
    expect(edge).toMatchObject({ id: 'e1', source: 'a', target: 'b', animated: true })
  })

  it('marks a component unused only when nothing else leads to it', () => {
    const link = (id: string, from: string, to: string, unreached: boolean) => ({ id, from, to, type: 'synchronous' as const, config: {}, metadata: { source: { file: 'a.py', line: 1 }, ...(unreached ? { unreached } : {}) } })
    const doc = docWith(
      ['a', 'b', 'old', 'mixed'].map((id) => createComponent('service', { x: 0, y: 0 }, id, [])),
      [link('1', 'a', 'old', true), link('2', 'a', 'mixed', true), link('3', 'b', 'mixed', false)],
    )
    expect(documentToGraph(doc).nodes.filter((n) => n.data.unused).map((n) => n.id)).toEqual(['old'])
  })
})
