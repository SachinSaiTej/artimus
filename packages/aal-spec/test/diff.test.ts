import { describe, expect, it } from 'vitest'
import {
  applyCommand,
  componentChangeSets,
  createComponent,
  createEmptyAalDocument,
  diffDocuments,
  type AalCommand,
  type AalDocument,
} from '../src/index'

function base(): AalDocument {
  const doc = createEmptyAalDocument({ id: 'sys', name: 'Shop' })
  const api = createComponent('api_gateway', { x: 0, y: 0 }, 'api', [])
  const svc = createComponent('service', { x: 200, y: 0 }, 'svc', [api.name])
  return {
    ...doc,
    components: [api, svc],
    connections: [{ id: 'k1', from: 'api', to: 'svc', type: 'synchronous', config: {}, metadata: {} }],
  }
}

const run = (doc: AalDocument, command: AalCommand) => {
  const r = applyCommand(doc, command)
  if (!r.ok) throw new Error(JSON.stringify(r.issues))
  return r.doc
}

describe('diffDocuments', () => {
  it('identical documents → empty diff', () => {
    const d = diffDocuments(base(), base())
    expect(d).toEqual({ added: [], removed: [], changed: [], isEmpty: true })
  })

  it('reports added and removed entities by id with names', () => {
    const before = base()
    const after = run(before, {
      op: 'batch',
      commands: [
        { op: 'addComponent', component: createComponent('cache', { x: 0, y: 200 }, 'cache', ['API Gateway', 'Service']) },
        { op: 'disconnect', id: 'k1' },
      ],
    })
    const d = diffDocuments(before, after)
    expect(d.added).toEqual([{ kind: 'component', id: 'cache', name: 'Cache' }])
    expect(d.removed).toEqual([{ kind: 'connection', id: 'k1' }])
    expect(d.isEmpty).toBe(false)
  })

  it('reports leaf field changes with before/after, including added and removed keys', () => {
    const before = base()
    const after = run(before, {
      op: 'batch',
      commands: [
        { op: 'updateComponent', id: 'svc', patch: { name: 'Orders', config: { capacityRps: 999, processingLatencyMs: null, tier: 'gold' } } },
        { op: 'updateConnection', id: 'k1', patch: { protocol: 'gRPC' } },
      ],
    })
    const d = diffDocuments(before, after)
    const svc = d.changed.find((c) => c.id === 'svc')!
    expect(svc.name).toBe('Orders')
    expect(svc.fieldPaths).toEqual([
      { path: 'config.capacityRps', before: 2000, after: 999 },
      { path: 'config.processingLatencyMs', before: 20, after: undefined },
      { path: 'config.tier', before: undefined, after: 'gold' },
      { path: 'name', before: 'Service', after: 'Orders' },
    ])
    expect(d.changed.find((c) => c.id === 'k1')!.fieldPaths).toEqual([{ path: 'protocol', before: undefined, after: 'gRPC' }])
  })

  it('ignores position-only changes unless includeLayout', () => {
    const before = base()
    const after = run(before, { op: 'moveComponent', id: 'svc', position: { x: 500, y: 40 } })
    expect(diffDocuments(before, after).isEmpty).toBe(true)
    const withLayout = diffDocuments(before, after, { includeLayout: true })
    expect(withLayout.changed[0]!.fieldPaths).toEqual([
      { path: 'position.x', before: 200, after: 500 },
      { path: 'position.y', before: 0, after: 40 },
    ])
  })

  it('compares arrays as one value (scenario faults, group members)', () => {
    const before = { ...base(), groups: [{ id: 'g', name: 'Core', componentIds: ['api'], metadata: {} }] }
    const after = { ...before, groups: [{ ...before.groups[0]!, componentIds: ['api', 'svc'] }] }
    expect(diffDocuments(before, after).changed).toEqual([
      { kind: 'group', id: 'g', name: 'Core', fieldPaths: [{ path: 'componentIds', before: ['api'], after: ['api', 'svc'] }] },
    ])
  })

  it('reports system and document-level changes', () => {
    const before = base()
    const after = run(before, { op: 'updateSystem', patch: { name: 'Shop v2', description: 'x' } })
    const d = diffDocuments(before, { ...after, metadata: { createdWith: 'Artimus' } })
    expect(d.changed.map((c) => c.kind)).toEqual(['document', 'system'])
    expect(d.changed[1]!.fieldPaths.map((f) => f.path)).toEqual(['description', 'name'])
  })

  it('componentChangeSets picks component ids for canvas highlighting', () => {
    const before = base()
    const after = run(before, {
      op: 'batch',
      commands: [
        { op: 'duplicateComponents', items: [{ sourceId: 'svc', newId: 'svc2' }] },
        { op: 'updateComponent', id: 'api', patch: { name: 'Edge' } },
        { op: 'updateConnection', id: 'k1', patch: { type: 'asynchronous' } },
      ],
    })
    const sets = componentChangeSets(diffDocuments(before, after))
    expect([...sets.added]).toEqual(['svc2'])
    expect([...sets.changed]).toEqual(['api'])
  })

  it('is the inverse view: swapping arguments swaps added/removed', () => {
    const before = base()
    const after = run(before, { op: 'removeComponent', id: 'svc' })
    const forward = diffDocuments(before, after)
    const backward = diffDocuments(after, before)
    expect(forward.removed.map((r) => r.id).sort()).toEqual(backward.added.map((r) => r.id).sort())
  })
})
