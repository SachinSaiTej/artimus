import { describe, it, expect } from 'vitest'
import { createEmptyAalDocument, createComponent, flowMembers, readFlows, type AalDocument } from '../src/index'

const component = (id: string) => createComponent('service', { x: 0, y: 0 }, id, [])
const docWith = (flows: unknown): AalDocument => ({ ...createEmptyAalDocument({ id: 's', name: 's' }), components: [component('a'), component('b')], metadata: { flows } })
const flow = { id: 'a GET /', kind: 'http', name: 'GET /', entry: 'a', steps: [{ from: 'a', to: 'b', label: 'x' }], gaps: [] }

describe('readFlows', () => {
  it('returns stored flows and what they touch', () => {
    const [found] = readFlows(docWith([flow]))
    expect(found).toEqual(flow)
    expect(flowMembers(found!)).toEqual({ components: new Set(['a', 'b']), pairs: new Set(['a>b']) })
  })
  it('ignores malformed, duplicate, and orphaned entries', () => {
    expect(readFlows(docWith('nope'))).toEqual([])
    expect(readFlows(docWith([null, { id: 1 }, { ...flow, entry: 'gone' }, flow, flow]))).toHaveLength(1)
  })
  it('says when a step went through a removed component', () => {
    const [found] = readFlows(docWith([{ ...flow, steps: [...flow.steps, { from: 'b', to: 'gone', label: 'y' }] }]))
    expect(found!.steps).toHaveLength(1)
    expect(found!.gaps[0]).toMatch(/1 step/)
  })
})
