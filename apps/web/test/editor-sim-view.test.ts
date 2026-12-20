import { describe, it, expect } from 'vitest'
import {
  createEmptyAalDocument,
  type AalComponent,
  type AalConnection,
  type AalDocument,
} from '@artimus/aal-spec'
import { pickDefaultEntry, utilizationColor, formatUtilization, STATUS_COLOR } from '@/editor/sim-view'

function comp(id: string, type: string): AalComponent {
  return { id, type, name: id, position: { x: 0, y: 0 }, config: {}, metadata: {} }
}
function conn(id: string, from: string, to: string): AalConnection {
  return { id, from, to, type: 'synchronous', config: {}, metadata: {} }
}
function doc(components: AalComponent[], connections: AalConnection[] = []): AalDocument {
  return { ...createEmptyAalDocument({ id: 's', name: 'S' }), components, connections }
}

describe('pickDefaultEntry', () => {
  it('prefers a source-behaviour component (client)', () => {
    const d = doc([comp('svc', 'service'), comp('u', 'client')])
    expect(pickDefaultEntry(d)).toBe('u')
  })

  it('falls back to a component with no inbound connections', () => {
    const d = doc([comp('a', 'service'), comp('b', 'service')], [conn('e', 'a', 'b')])
    expect(pickDefaultEntry(d)).toBe('a')
  })

  it('falls back to the first component when everything has inbound (cycle)', () => {
    const d = doc([comp('a', 'service'), comp('b', 'service')], [conn('e1', 'a', 'b'), conn('e2', 'b', 'a')])
    expect(pickDefaultEntry(d)).toBe('a')
  })

  it('returns null for an empty document', () => {
    expect(pickDefaultEntry(doc([]))).toBeNull()
  })
})

describe('utilizationColor', () => {
  it('is neutral for uncapped components', () => {
    expect(utilizationColor('ok', null)).toBe('#64748b')
  })
  it('maps status to color when capped', () => {
    expect(utilizationColor('ok', 0.2)).toBe(STATUS_COLOR.ok)
    expect(utilizationColor('warning', 0.85)).toBe(STATUS_COLOR.warning)
    expect(utilizationColor('overloaded', 1.5)).toBe(STATUS_COLOR.overloaded)
  })
})

describe('formatUtilization', () => {
  it('formats a percentage or dash', () => {
    expect(formatUtilization(null)).toBe('—')
    expect(formatUtilization(0.5)).toBe('50%')
    expect(formatUtilization(1.5)).toBe('150%')
  })
})
