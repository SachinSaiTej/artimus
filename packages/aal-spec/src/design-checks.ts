/**
 * Design checks: fixed rules about what tends to go wrong in production. Apart from
 * validation, which is about whether a design makes sense at all: a check never
 * blocks anything, and one that does not fit can be dismissed with a reason, which is
 * kept in `metadata.dismissedChecks` so it is not raised again.
 */
import { z } from 'zod'
import { getComponentTypeDef } from './catalogue'
import { placements } from './places'
import type { AalComponent, AalDocument } from './types'

export interface DesignRule {
  id: string
  title: string
  why: string
}

export const DESIGN_RULES = [
  { id: 'SINGLE_DATABASE', title: 'Only one copy of a database', why: 'If it fails, everything that needs it fails too, until it is back.' },
  { id: 'ONE_ZONE', title: 'All copies in one zone', why: 'Several copies do not help when the zone they share fails.' },
  { id: 'SHARED_DATABASE', title: 'Services share a database', why: 'A change to its tables for one service can break the other, and both slow down together.' },
  { id: 'CLIENT_TO_DATABASE', title: 'Clients reach a database directly', why: 'Nothing checks who may read or change what, and its structure can no longer change freely.' },
  { id: 'NO_TIMEOUT', title: 'A call without a timeout', why: 'When the other side hangs, the caller waits forever and runs out of room for other requests.' },
  { id: 'STACKED_RETRIES', title: 'Retries on top of retries', why: 'Each layer multiplies the tries of the one above, so a small problem becomes a flood of calls.' },
] as const satisfies readonly DesignRule[]

export type DesignRuleId = (typeof DESIGN_RULES)[number]['id']

export interface DesignFinding {
  /** Rule and entity, so a dismissal survives everything except deleting the entity. */
  id: string
  rule: DesignRuleId
  message: string
  /** Component or connection; the first is the one to show. */
  entityIds: string[]
}

export interface DismissedCheck {
  id: string
  reason: string
}

const DATABASE = /^(relational_database|nosql_database)$/
const RUNS_CODE = /^(service|worker|scheduler|serverless_function)$/
const copiesOf = (c: AalComponent): number => c.config.autoscaling?.minReplicas ?? c.config.replicas ?? 1

export function runDesignChecks(doc: AalDocument): DesignFinding[] {
  const findings: DesignFinding[] = []
  const add = (rule: DesignRuleId, message: string, entityIds: string[]): void => void findings.push({ id: `${rule}:${entityIds[0]}`, rule, message, entityIds })
  const byId = new Map(doc.components.map((c) => [c.id, c]))
  const where = placements(doc)
  const links = doc.connections.flatMap((k) => {
    const [from, to] = [byId.get(k.from), byId.get(k.to)]
    return from && to ? [{ k, from, to }] : []
  })
  // Two databases that copy to each other are the two copies.
  const replicated = new Set(links.filter((l) => l.k.type === 'replication').flatMap((l) => [l.from.id, l.to.id]))

  for (const c of doc.components) {
    const copies = copiesOf(c)
    const places = where.get(c.id) ?? []
    if (DATABASE.test(c.type)) {
      if (copies < 2 && !replicated.has(c.id)) add('SINGLE_DATABASE', `${c.name} has one copy.`, [c.id])
      const callers = new Map(links.filter((l) => l.to.id === c.id).map((l) => [l.from.id, l.from]))
      const services = [...callers.values()].filter((s) => s.type === 'service')
      if (services.length > 1) add('SHARED_DATABASE', `${c.name} is used by ${services.map((s) => s.name).join(', ')}.`, [c.id, ...services.map((s) => s.id)])
      if ([...callers.values()].some((s) => s.type === 'client')) add('CLIENT_TO_DATABASE', `${c.name} is called without a service in between.`, [c.id])
    }
    if (copies > 1 && places.length === 1 && places[0]!.kind === 'zone') add('ONE_ZONE', `All ${copies} copies of ${c.name} are in ${places[0]!.name}.`, [c.id])
  }

  for (const { k, from, to } of links) {
    if (k.type !== 'synchronous') continue
    const retries = (n: unknown): number => (typeof n === 'number' ? n : 0)
    if (RUNS_CODE.test(from.type) && getComponentTypeDef(to.type)?.simulationBehavior !== 'source' && !k.config.timeoutMs) add('NO_TIMEOUT', `${from.name} → ${to.name}`, [k.id])
    const next = links.find((l) => l.from.id === to.id && l.k.type === 'synchronous' && retries(l.k.config.retries) > 0)
    if (retries(k.config.retries) > 0 && next) {
      const tries = (1 + retries(k.config.retries)) * (1 + retries(next.k.config.retries))
      add('STACKED_RETRIES', `${from.name} → ${to.name} → ${next.to.name}: one request can become ${tries} calls.`, [k.id, next.k.id])
    }
  }
  const order = new Map<string, number>(DESIGN_RULES.map((r, i) => [r.id, i]))
  return findings.sort((a, b) => order.get(a.rule)! - order.get(b.rule)!)
}

const dismissed = z.object({ id: z.string().min(1), reason: z.string() })

export function readDismissedChecks(doc: AalDocument): DismissedCheck[] {
  const stored = doc.metadata.dismissedChecks
  return Array.isArray(stored) ? stored.flatMap((d) => dismissed.safeParse(d).data ?? []) : []
}
