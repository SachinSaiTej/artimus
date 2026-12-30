import { describe, expect, it } from 'vitest'
import { applyCommand, checkAalDocument, diffDocuments, parseAalDocument, type AalCommand, type AalDocument } from '../src/index'

const base = {
  aalVersion: '1.3', system: { id: 's', name: 'S' },
  components: ['a', 'b', 'c'].map((id) => ({ id, type: 'service', name: id })),
  connections: [{ id: 'ab', from: 'a', to: 'b' }, { id: 'bc', from: 'b', to: 'c' }],
}
const open = (extra: object = {}) => {
  const parsed = parseAalDocument({ ...base, ...extra })
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors))
  return parsed.document
}
const run = (doc: AalDocument, command: AalCommand) => {
  const result = applyCommand(doc, command)
  if (!result.ok) throw new Error(result.issues[0]!.message)
  return result.doc
}
const types = [{ id: 't1', name: 'View', share: 90, connectionIds: ['ab'] }, { id: 't2', name: 'Order', share: 10, connectionIds: ['ab', 'bc'] }]

describe('AAL 1.3', () => {
  it('keeps request types, traffic, and autoscaling', () => {
    const doc = open({
      requestTypes: types,
      scenarios: [{ id: 'x', name: 'Sale', workload: { entryComponentId: 'a', arrivalRatePerSec: 5, traffic: { shape: 'spike', peakMultiplier: 4 } } }],
    })
    expect(doc.requestTypes).toEqual(types)
    expect(doc.scenarios[0]!.workload!.traffic).toEqual({ shape: 'spike', peakMultiplier: 4 })
    const scaled = run(doc, { op: 'updateComponent', id: 'b', patch: { config: { autoscaling: { minReplicas: 2, maxReplicas: 5 } } } })
    expect(scaled.components[1]!.config.autoscaling).toEqual({ minReplicas: 2, maxReplicas: 5 })
  })

  it('leaves documents without them alone', () => expect('requestTypes' in open({ aalVersion: '1.2' })).toBe(false))

  it.each([{ minReplicas: 0 }, { minReplicas: 4, maxReplicas: 2 }, { targetUtilization: 1.2 }, { startupSeconds: -1 }])('rejects autoscaling %j', (autoscaling) => {
    expect(applyCommand(open(), { op: 'updateComponent', id: 'a', patch: { config: { autoscaling } } }).ok).toBe(false)
  })

  it('rejects a negative share, a duplicate id, and an unknown shape', () => {
    expect(applyCommand(open(), { op: 'setRequestTypes', requestTypes: [{ ...types[0]!, share: -1 }] }).ok).toBe(false)
    expect(applyCommand(open(), { op: 'setRequestTypes', requestTypes: [types[0]!, types[0]!] }).ok).toBe(false)
    expect(parseAalDocument({ ...base, scenarios: [{ id: 'x', name: 'X', workload: { entryComponentId: 'a', arrivalRatePerSec: 1, traffic: { shape: 'zigzag' } } }] }).ok).toBe(false)
  })

  it('drops a removed connection from every path, and an empty list disappears', () => {
    const doc = run(open(), { op: 'setRequestTypes', requestTypes: types })
    expect(run(doc, { op: 'disconnect', id: 'bc' }).requestTypes!.map((t) => t.connectionIds)).toEqual([['ab'], ['ab']])
    expect(run(doc, { op: 'removeComponent', id: 'b' }).requestTypes!.map((t) => t.connectionIds)).toEqual([[], []])
    expect('requestTypes' in run(doc, { op: 'setRequestTypes', requestTypes: [] })).toBe(false)
  })

  it('warns about a missing connection and shows types in a comparison', () => {
    const doc = open({ requestTypes: [{ ...types[0]!, connectionIds: ['gone'] }] })
    expect(checkAalDocument(doc)).toMatchObject([{ severity: 'warning', code: 'REQUEST_TYPE_MISSING_CONNECTION' }])
    expect(diffDocuments(open(), doc).added).toEqual([{ kind: 'requestType', id: 't1', name: 'View' }])
  })
})
