/**
 * Paths of APIs, messages, and scheduled jobs, stored in `metadata.flows` by the
 * code reader. Documents can be imported from anywhere, so the stored value is
 * checked here and anything malformed is left out instead of breaking a view.
 */
import { z } from 'zod'
import type { AalDocument } from './types'

const step = z.object({
  /** Component ids. */
  from: z.string(),
  to: z.string(),
  label: z.string(),
  file: z.string().optional(),
  line: z.number().optional(),
  async: z.boolean().optional(),
  /** Function the call is written in. */
  in: z.string().optional(),
  /** What a database step runs: SQL, or the code that builds the query. Values are masked. */
  query: z.object({ kind: z.enum(['sql', 'code']), text: z.string() }).optional(),
})

const flow = z.object({
  id: z.string().min(1),
  kind: z.enum(['http', 'grpc', 'message', 'schedule']),
  name: z.string(),
  method: z.string().optional(),
  path: z.string().optional(),
  /** How often a scheduled job or background loop runs. */
  timing: z.string().optional(),
  /** What it is for, in the words of its author. */
  description: z.string().optional(),
  /** Component that receives the request first. */
  entry: z.string(),
  file: z.string().optional(),
  line: z.number().optional(),
  /** The method that handles it: the service's component id, and a method id of its code map. */
  handler: z.object({ component: z.string(), method: z.string() }).optional(),
  steps: z.array(step),
  /** What could not be followed, in plain words. */
  gaps: z.array(z.string()).default([]),
})

export type AalFlowStep = z.infer<typeof step>
export type AalFlow = z.infer<typeof flow>

/** Flows whose components still exist. Steps touching a deleted component are dropped and named as a gap. */
export function readFlows(doc: AalDocument): AalFlow[] {
  const stored = doc.metadata.flows
  if (!Array.isArray(stored)) return []
  const ids = new Set(doc.components.map((c) => c.id))
  const seen = new Set<string>()
  return stored.flatMap((raw) => {
    const parsed = flow.safeParse(raw)
    if (!parsed.success || !ids.has(parsed.data.entry) || seen.has(parsed.data.id)) return []
    seen.add(parsed.data.id)
    const steps = parsed.data.steps.filter((s) => ids.has(s.from) && ids.has(s.to))
    const removed = parsed.data.steps.length - steps.length
    return [{ ...parsed.data, steps, gaps: [...parsed.data.gaps, ...(removed ? [`${removed} step(s) go through components that were removed from the diagram`] : [])] }]
  })
}

/** Everything a flow touches: component ids, and the `from>to` pairs it follows. */
export function flowMembers(flow: AalFlow): { components: Set<string>; pairs: Set<string> } {
  return {
    components: new Set([flow.entry, ...flow.steps.flatMap((s) => [s.from, s.to])]),
    pairs: new Set(flow.steps.map((s) => `${s.from}>${s.to}`)),
  }
}
