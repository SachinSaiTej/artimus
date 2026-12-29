import { describe, it, expect } from 'vitest'
import { createComponent, createEmptyAalDocument, type AalDocument, type AalFlow } from '@artimus/aal-spec'
import { filterFlows, flowPath, highlightEdges, highlightNodes } from '../src/editor/flow-path'
import { documentToGraph } from '../src/editor/aal-mapping'

const connection = (from: string, to: string) => ({ id: `${from}-${to}`, from, to, type: 'synchronous' as const, config: {}, metadata: {} })
const doc: AalDocument = {
  ...createEmptyAalDocument({ id: 's', name: 's' }),
  components: [
    createComponent('client', { x: 0, y: 0 }, 'users', []),
    createComponent('service', { x: 1, y: 0 }, 'api', []),
    createComponent('service', { x: 2, y: 0 }, 'other', []),
    createComponent('relational_database', { x: 3, y: 0 }, 'db', []),
  ],
  connections: [connection('users', 'api'), connection('api', 'db'), connection('api', 'other'), connection('other', 'db')],
}
const flow: AalFlow = { id: 'f', kind: 'http', name: 'GET /x', method: 'GET', path: '/x', entry: 'api', steps: [{ from: 'api', to: 'db', label: 'find' }], gaps: [] }

describe('API path on the canvas', () => {
  it('covers the caller, the entry, and only the connections actually used', () => {
    const path = flowPath(doc, flow)
    expect([...path.components].sort()).toEqual(['api', 'db', 'users'])
    expect([...path.connections].sort()).toEqual(['api-db', 'users-api'])
  })
  it('shows the queue that delivers a message', () => {
    const withQueue = { ...doc, components: [...doc.components, createComponent('event_stream', { x: 0, y: 1 }, 'kafka', [])], connections: [...doc.connections, connection('kafka', 'api')] }
    const path = flowPath(withQueue, { ...flow, kind: 'message' })
    expect([...path.components].sort()).toEqual(['api', 'db', 'kafka'])
    expect([...path.connections].sort()).toEqual(['api-db', 'kafka-api'])
  })
  it('does not show users calling a scheduled job', () => {
    expect([...flowPath(doc, { ...flow, kind: 'schedule' }).components].sort()).toEqual(['api', 'db'])
  })
  it('marks everything else as off the path and leaves the inputs alone', () => {
    const graph = documentToGraph(doc)
    const path = flowPath(doc, flow)
    expect(highlightNodes(graph.nodes, path).map((n) => n.data.path)).toEqual(['on', 'on', 'off', 'on'])
    expect(highlightEdges(graph.edges, path).map((e) => e.className)).toEqual(['on-path', 'on-path', 'off-path', 'off-path'])
    expect(graph.nodes.every((n) => n.data.path === undefined)).toBe(true)
    expect(highlightNodes(graph.nodes, null)).toBe(graph.nodes)
  })
  it('searches names, services, and steps', () => {
    const name = (id: string) => ({ api: 'Orders', db: 'Orders DB' })[id] ?? id
    expect(filterFlows([flow], 'orders find', name)).toHaveLength(1)
    expect(filterFlows([flow], 'payments', name)).toHaveLength(0)
  })
})
