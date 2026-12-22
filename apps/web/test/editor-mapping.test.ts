import { describe, it, expect } from 'vitest'
import { createEmptyAalDocument, type AalDocument } from '@artimus/aal-spec'
import {
  applyNodePositions,
  componentToNode,
  connectionToEdge,
  documentToGraph,
  duplicateComponent,
  edgeVisualForType,
  makeComponent,
} from '@/editor/aal-mapping'

function docWith(components: AalDocument['components'], connections: AalDocument['connections']) {
  return { ...createEmptyAalDocument({ id: 'sys', name: 'Sys' }), components, connections }
}

describe('duplicateComponent', () => {
  it('copies under a new id with an offset position and a unique name', () => {
    const source = makeComponent('service', { x: 100, y: 50 }, 'c1', [])
    const copy = duplicateComponent(source, 'c2', [source.name])
    expect(copy.id).toBe('c2')
    expect(copy.type).toBe(source.type)
    expect(copy.name).not.toBe(source.name)
    expect(copy.position).toEqual({ x: 136, y: 86 })
  })

  it('deep-copies config so edits do not leak back to the source', () => {
    const source = makeComponent('service', { x: 0, y: 0 }, 'c1', [])
    source.config.capacityRps = 2000
    const copy = duplicateComponent(source, 'c2', [source.name])
    copy.config.capacityRps = 9999
    expect(source.config.capacityRps).toBe(2000)
  })
})

describe('aal-mapping', () => {
  it('documentToGraph maps components→nodes and connections→edges', () => {
    const doc = docWith(
      [makeComponent('service', { x: 1, y: 2 }, 'c1', [])],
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

  it('makeComponent applies the catalogue default config and a known label', () => {
    const c = makeComponent('service', { x: 0, y: 0 }, 'c1', [])
    expect(c.name).toBe('Service')
    expect(c.type).toBe('service')
    expect(c.config.capacityRps).toBe(2000)
    expect(c.config.processingLatencyMs).toBe(20)
  })

  it('makeComponent disambiguates duplicate names', () => {
    const first = makeComponent('service', { x: 0, y: 0 }, 'c1', [])
    const second = makeComponent('service', { x: 0, y: 0 }, 'c2', [first.name])
    const third = makeComponent('service', { x: 0, y: 0 }, 'c3', [first.name, second.name])
    expect(second.name).toBe('Service 2')
    expect(third.name).toBe('Service 3')
  })

  it('makeComponent tolerates unknown types (open language)', () => {
    const c = makeComponent('quantum_widget', { x: 0, y: 0 }, 'c1', [])
    expect(c.name).toBe('quantum_widget')
    expect(c.config).toEqual({})
  })

  it('applyNodePositions folds node positions back but preserves other fields', () => {
    const doc = docWith([makeComponent('cache', { x: 0, y: 0 }, 'c1', [])], [])
    const node = { ...componentToNode(doc.components[0]!), position: { x: 99, y: 42 } }
    const next = applyNodePositions(doc, [node])
    expect(next.components[0]!.position).toEqual({ x: 99, y: 42 })
    expect(next.components[0]!.config.capacityRps).toBe(50000) // cache default preserved
    expect(next.components[0]!.name).toBe('Cache')
  })

  it('applyNodePositions ignores nodes with no matching component', () => {
    const doc = docWith([makeComponent('cache', { x: 5, y: 5 }, 'c1', [])], [])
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
})
