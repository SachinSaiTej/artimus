/** Why a component is there, in the author's words. Stored in its `metadata.decision`. */
import type { AalDocument } from '@artimus/aal-spec'

export interface Decision {
  reason?: string
  alternatives?: string
  tradeoffs?: string
}

export const DECISION_FIELDS: { key: keyof Decision; label: string; placeholder: string }[] = [
  { key: 'reason', label: 'Why this?', placeholder: 'Orders need transactions across two tables' },
  { key: 'alternatives', label: 'What else did you consider?', placeholder: 'A document store: no joins for reports' },
  { key: 'tradeoffs', label: 'What does it cost you?', placeholder: 'Writes do not scale past one primary' },
]

/** Null when nothing is written down. Anything that is not text is ignored: files come from anywhere. */
export function readDecision(metadata: Record<string, unknown>): Decision | null {
  const stored = metadata.decision
  if (typeof stored !== 'object' || stored === null) return null
  const decision: Decision = {}
  for (const { key } of DECISION_FIELDS) {
    const text = (stored as Record<string, unknown>)[key]
    if (typeof text === 'string' && text.trim()) decision[key] = text
  }
  return Object.keys(decision).length > 0 ? decision : null
}

/** The value to store after one field changed; null removes the note. */
export function withDecisionField(metadata: Record<string, unknown>, key: keyof Decision, text: string): Decision | null {
  return readDecision({ decision: { ...readDecision(metadata), [key]: text.trim() } })
}

export function decisionSummary(metadata: Record<string, unknown>): string | undefined {
  const decision = readDecision(metadata)
  return decision ? DECISION_FIELDS.flatMap(({ key, label }) => (decision[key] ? [`${label} ${decision[key]}`] : [])).join('\n') : undefined
}

export const hasDecisions = (doc: AalDocument): boolean => doc.components.some((c) => readDecision(c.metadata))
