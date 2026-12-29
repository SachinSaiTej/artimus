/** Says in plain words what an API or job does, from the steps read from its code. */
import type { AalFlow, AalFlowStep } from '@artimus/aal-spec'

const HTTP_CALL = /^(GET|POST|PUT|PATCH|DELETE|HEAD|ANY) /
const PUBLISH = /^(queue|publish)(?: (.+))?$/

/** Tables a masked SQL statement names, without names that `with x as (…)` makes up. */
function tablesOf(sql: string, word: RegExp): string[] {
  const temporary = new Set([...sql.matchAll(/(\w+)\s+as\s*\(/gi)].map((m) => m[1]!.toLowerCase()))
  const names = [...sql.matchAll(word)].map((m) => m[1]!.replace(/["`[\]]/g, ''))
  return [...new Set(names)].filter((n) => /^[\w.]+$/.test(n) && !temporary.has(n.toLowerCase()))
}

function sqlAction(sql: string, store: string): string {
  const change = /\b(?:(insert)\s+(?:\w+\s+)?into|(delete)\s+(?:\w+\s+)?from|(merge)\s+into|(replace)\s+into)\s+([\w."`[\]]+)/i.exec(sql)
  const updated = /^(?:with\b.*\)\s*)?update\s+([\w."`[\]]+)/i.exec(sql)
  if (updated) return `Updates ${updated[1]!.replace(/["`[\]]/g, '')}`
  if (change) return `${change[2] ? 'Deletes from' : 'Writes to'} ${change[5]!.replace(/["`[\]]/g, '')}`
  if (!/^(select|with|from)\b/i.test(sql)) return `Runs SQL on ${store}`
  const tables = tablesOf(sql, /\b(?:from|join)\s+([\w."`[\]]+)/gi)
  return `Reads ${tables.length === 0 ? store : tables.length > 2 ? `${tables.slice(0, 2).join(', ')} and ${tables.length - 2} more` : tables.join(' and ')}`
}

/** Null when the call's name does not say whether it reads or writes. */
function methodAction(method: string): string | null {
  if (/^(delete|remove|zrem|hdel|del$|bulk_delete)/i.test(method)) return 'Deletes from'
  if (/^(update|bulk_update|modify|upsert|increment|incr)/i.test(method)) return 'Updates'
  if (/^(save|insert|create|add|put|set|write|persist|merge|store|upload|bulk_create|get_or_create|update_or_create|copy_from|index$)/i.test(method)) return 'Writes to'
  if (/^(find|get|select|filter|first|last$|all$|count|exists|fetch|query|scalar|aggregate|read|list|search|load|values|exclude|prefetch|mget|hget|download|head)/i.test(method)) return 'Reads'
  return null
}

/** One step: `Deletes from reports`, `Calls api.rates.io`. */
export function stepAction(step: AalFlowStep, nameOf: (id: string) => string): string {
  const target = nameOf(step.to)
  if (step.query?.kind === 'sql') return sqlAction(step.query.text, target)
  if (step.query) {
    // `session.exec(delete(Item).where(…))`: the statement says more than `exec`.
    const built = /\b(?:\w+_)?(select|insert|update|delete)\(\s*([A-Z]\w*)/.exec(step.query.text)
    if (built) return `${{ select: 'Reads', insert: 'Writes to', update: 'Updates', delete: 'Deletes from' }[built[1] as 'select' | 'insert' | 'update' | 'delete']} ${built[2]}`
    // Django: `Order.objects.filter(…)` names the model.
    const model = /^([A-Z]\w*)\.objects\b/.exec(step.query.text)?.[1]
    return `${methodAction(step.label) ?? 'Uses'} ${model ?? target}`
  }
  if (HTTP_CALL.test(step.label)) return `Calls ${target}`
  const sent = PUBLISH.exec(step.label)
  if (sent) return sent[2] ? `Sends ${sent[2]} to ${target}` : `Sends a message to ${target}`
  return `Uses ${target}`
}

/** What a flow does, each thing once, in order. Steps that only pass work along (a clock starting a service, a queue handing over a task) say nothing new. */
export function flowActions(flow: AalFlow, nameOf: (id: string) => string): string[] {
  const work = flow.steps.filter((s) => !isHandover(flow, s))
  return [...new Set(work.map((s) => stepAction(s, nameOf)))]
}

/** The clock starting the job, or a queue handing a message to its consumer. */
export function isHandover(flow: AalFlow, step: AalFlowStep): boolean {
  if (step.async !== true || step.query || PUBLISH.test(step.label) || HTTP_CALL.test(step.label)) return false
  return (flow.kind === 'schedule' && step === flow.steps[0]) || flow.steps.some((s) => s !== step && s.to === step.from)
}
