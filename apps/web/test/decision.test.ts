import { expect, it } from 'vitest'
import { createComponent, type AalDocument } from '@artimus/aal-spec'
import { decisionSummary, readDecision, withDecisionField } from '@/editor/decision'
import { componentToNode } from '@/editor/aal-mapping'

it('ignores notes that are not text', () => {
  for (const decision of [undefined, null, 'x', [], {}, { reason: 3 }, { reason: '  ' }]) expect(readDecision({ decision })).toBeNull()
  expect(readDecision({ decision: { reason: 'a', other: 'b', tradeoffs: 1 } })).toEqual({ reason: 'a' })
})

it('changes one answer, and removes the note with the last one', () => {
  const metadata = { decision: { reason: 'a', tradeoffs: 'b' } }
  expect(withDecisionField(metadata, 'reason', ' c ')).toEqual({ reason: 'c', tradeoffs: 'b' })
  expect(withDecisionField({ decision: { reason: 'a' } }, 'reason', '')).toBeNull()
})

it('marks the component on the diagram', () => {
  const component: AalDocument['components'][number] = createComponent('cache', { x: 0, y: 0 }, 'c1')
  expect(componentToNode(component).data.decision).toBeUndefined()
  const metadata = { decision: { reason: 'Fast reads', tradeoffs: 'Stale data' } }
  expect(componentToNode({ ...component, metadata }).data.decision).toBe(decisionSummary(metadata))
  expect(decisionSummary(metadata)).toBe('Why this? Fast reads\nWhat does it cost you? Stale data')
})
