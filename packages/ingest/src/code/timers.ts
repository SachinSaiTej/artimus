/**
 * Work that starts on a clock instead of a request: scheduled jobs and background
 * loops, with how often they run. Reads the syntax tree once; what the job calls
 * is resolved later like any other function.
 */
import type { Node } from 'web-tree-sitter'
import { normalizeCallee, type TimerFact } from './facts'
import type { Language } from './languages'
import { cronFields, unitSeconds, type Timing } from './timing'

const children = (node: Node): Node[] => node.namedChildren.filter((c): c is Node => c !== null)
const text = (node: Node | null | undefined): string => node?.text ?? ''
const isString = (node: Node): boolean => node.type === 'string' || node.type === 'string_literal'
const unquote = (node: Node): string => node.text.replace(/^[A-Za-z]*("""|'''|"|')/, '').replace(/("""|'''|"|')$/, '')
const isCall = (node: Node): boolean => /^(call|method_invocation|object_creation_expression)$/.test(node.type)

function calleeOf(node: Node): string {
  const args = node.childForFieldName('arguments')
  return normalizeCallee(args ? node.text.slice(0, args.startIndex - node.startIndex) : node.text)
}
const last = (path: string): string => path.split('.').pop()!

interface Args {
  positional: Node[]
  named: Map<string, Node>
}

function argsOf(node: Node): Args {
  const list = node.childForFieldName('arguments')
  const out: Args = { positional: [], named: new Map() }
  for (const c of list ? children(list) : []) {
    if (c.type === 'keyword_argument' || c.type === 'element_value_pair') {
      out.named.set(text(c.childForFieldName('name') ?? c.childForFieldName('key')), c.childForFieldName('value')!)
    } else if (!/comment/.test(c.type)) out.positional.push(c)
  }
  return out
}

/** Descendants, without entering nested functions or classes. */
function within(node: Node, depth = 0): Node[] {
  if (depth > 40) return []
  return children(node).flatMap((c) => (/^(function_definition|class_definition|class_declaration|method_declaration|lambda|lambda_expression|class_body)$/.test(c.type) ? [] : [c, ...within(c, depth + 1)]))
}

export function readTimers(root: Node, language: Language, symbolIds: ReadonlyMap<number, string>): TimerFact[] {
  const found: TimerFact[] = []
  const constants = new Map<string, Node>()

  // ---- Values ---------------------------------------------------------------

  /** A number, simple arithmetic, a constant from this file, or a setting with a default. */
  const value = (node: Node | null | undefined, depth = 0): { n?: number; setting?: string } => {
    if (!node || depth > 8) return {}
    const type = node.type
    if (/^(integer|float|decimal_integer_literal|decimal_floating_point_literal)$/.test(type)) {
      const n = Number(node.text.replace(/_/g, '').replace(/[LlDdFf]$/, ''))
      return Number.isFinite(n) ? { n } : {}
    }
    if (type === 'parenthesized_expression' || type === 'cast_expression') return value(node.childForFieldName('value') ?? node.namedChild(0), depth + 1)
    if (isString(node)) {
      const raw = unquote(node)
      const key = /^\$\{([^}:]+)(?::([^}]*))?\}$/.exec(raw)
      if (key) return { setting: key[1]!, ...(key[2] && Number.isFinite(Number(key[2])) ? { n: Number(key[2]) } : {}) }
      return raw !== '' && Number.isFinite(Number(raw)) ? { n: Number(raw) } : {}
    }
    if (type === 'binary_operator' || type === 'binary_expression') {
      const a = value(node.childForFieldName('left'), depth + 1)
      const b = value(node.childForFieldName('right'), depth + 1)
      const op = text(node.childForFieldName('operator'))
      const n = a.n === undefined || b.n === undefined ? undefined : op === '*' ? a.n * b.n : op === '+' ? a.n + b.n : op === '-' ? a.n - b.n : op === '/' && b.n !== 0 ? a.n / b.n : undefined
      const setting = a.setting ?? b.setting
      return { ...(n === undefined ? {} : { n }), ...(setting ? { setting } : {}) }
    }
    if (type === 'boolean_operator') {
      const a = value(node.childForFieldName('left'), depth + 1)
      return a.n === undefined ? { ...value(node.childForFieldName('right'), depth + 1), ...a } : a
    }
    if (isCall(node)) {
      const callee = calleeOf(node)
      const { positional } = argsOf(node)
      if (/^(int|float|Long\.parseLong|Integer\.parseInt)$/.test(callee)) return value(positional[0], depth + 1)
      if (/(^|\.)(getenv|environ\.get|getOrDefault|config|get)$/.test(callee) && positional[0] && isString(positional[0])) return { setting: unquote(positional[0]), ...only(value(positional[1], depth + 1).n) }
      return {}
    }
    if (type === 'subscript' && /environ/.test(node.text)) {
      const key = children(node).find(isString)
      return key ? { setting: unquote(key) } : {}
    }
    if (type === 'identifier' || type === 'attribute' || type === 'field_access') {
      const name = last(node.text)
      const constant = constants.get(name)
      if (constant && constant.id !== node.id) {
        const known = value(constant, depth + 1)
        if (known.n !== undefined || known.setting) return known
      }
      return type === 'attribute' || /^[A-Z][A-Z0-9_]+$/.test(name) ? { setting: name } : {}
    }
    return {}
  }
  const only = (n: number | undefined): { n?: number } => (n === undefined ? {} : { n })
  const every = (node: Node | null | undefined, unit: number): Timing => {
    const v = value(node)
    return { ...(v.n === undefined ? {} : { everySeconds: v.n * unit }), ...(v.setting ? { setting: v.setting, unitSeconds: unit } : {}) }
  }
  const constantText = (node: Node | undefined): string | undefined => {
    if (!node) return undefined
    if (isString(node)) return unquote(node)
    const constant = node.type === 'identifier' ? constants.get(node.text) : undefined
    return constant && isString(constant) ? unquote(constant) : undefined
  }
  const cron = (expression: string | undefined): Timing => {
    if (expression === undefined) return {}
    const key = /^[$#]?\{([^}:]+)(?::([^}]*))?\}$/.exec(expression)
    return key ? { setting: key[1]!, ...(key[2] ? { cron: key[2] } : {}) } : { cron: expression }
  }

  /** `minutes=5`, `hour=3, minute=30`, `timedelta(minutes=5)`, `crontab(...)`, `CronTrigger(...)`. */
  const parts = (named: Map<string, Node>): Timing => {
    let seconds = 0
    let setting: string | undefined
    let unit = 1
    let known = false
    for (const [name, node] of named) {
      const size = /^(weeks|days|hours|minutes|seconds)$/.test(name) ? unitSeconds(name) : undefined
      if (size === undefined) continue
      const v = value(node)
      if (v.n !== undefined) {
        seconds += v.n * size
        known = true
      }
      if (v.setting) [setting, unit] = [v.setting, size]
    }
    return { ...(known ? { everySeconds: seconds } : {}), ...(setting ? { setting, unitSeconds: unit } : {}) }
  }
  const fields = (named: Map<string, Node>, implied: '*' | '0'): Timing => {
    const names = ['minute', 'hour', 'day_of_month', 'month_of_year', 'day_of_week']
    const read = (name: string): string | undefined => {
      const alias = name === 'day_of_month' ? 'day' : name === 'month_of_year' ? 'month' : name
      const node = named.get(name) ?? named.get(alias)
      return node ? (isString(node) ? unquote(node) : (value(node).n?.toString() ?? '?')) : undefined
    }
    const given = names.map(read)
    const first = given.findIndex((g) => g !== undefined)
    if (first === -1) return implied === '*' ? { everySeconds: 60 } : {}
    if (given.includes('?')) return {}
    // APScheduler: units smaller than the first one given start at 0; Celery leaves them at `*`.
    const least = (i: number): string => (i < 2 ? '0' : first === 3 ? '1' : '*')
    // APScheduler counts weekdays from 0 = Monday; cron counts from 0 = Sunday.
    if (implied === '0' && given[4]) given[4] = given[4].replace(/\d/g, (d) => String((Number(d) + 1) % 7))
    return { cron: cronFields(given.map((g, i) => g ?? (i < first && implied === '0' ? least(i) : '*'))) }
  }
  const timingOf = (node: Node | null | undefined): Timing => {
    if (!node) return {}
    if (isCall(node)) {
      const name = last(calleeOf(node))
      const { positional, named } = argsOf(node)
      if (name === 'timedelta' || name === 'IntervalTrigger') return positional.length && !named.size ? every(positional[0], name === 'timedelta' ? 86400 : 604800) : parts(named)
      if (name === 'schedule') return timingOf(positional[0] ?? named.get('run_every'))
      if (/crontab$/i.test(name) && name !== 'from_crontab') return positional.length ? { cron: cronFields([0, 1, 2, 3, 4].map((i) => (positional[i] ? (isString(positional[i]!) ? unquote(positional[i]!) : text(positional[i])) : '*'))) } : fields(named, '*')
      if (name === 'CronTrigger') return fields(named, '0')
      if (name === 'from_crontab') return cron(constantText(positional[0]))
    }
    return every(node, 1)
  }

  // ---- Where they are declared ------------------------------------------------

  const scopeOf = (node: Node): string | undefined => {
    for (let at = node.parent; at; at = at.parent) {
      const id = symbolIds.get(at.id)
      if (id) return id
    }
    return undefined
  }
  const add = (node: Node, timing: Timing, target: { nodes?: (Node | null | undefined)[]; task?: string; on?: string; name?: string; loop?: boolean }): void => {
    const handlers: string[] = []
    const closures: string[] = []
    for (const given of target.nodes ?? []) {
      let t = given
      if (!t) continue
      // `task.s()`, `partial(job, 1)`, `new CleanupTask()`
      if (isCall(t) && /(^|\.)partial$/.test(calleeOf(t))) t = argsOf(t).positional[0] ?? t
      if (symbolIds.has(t.id)) closures.push(symbolIds.get(t.id)!)
      else if (isCall(t)) handlers.push(calleeOf(t).replace(/^new\s+/, '').replace(/\.(s|si|delay)$/, ''))
      else if (/^(identifier|attribute|field_access|method_reference|class_literal)$/.test(t.type)) handlers.push(normalizeCallee(t.text.replace(/::/g, '.').replace(/\.class$/, '')))
    }
    const scope = scopeOf(node)
    found.push({
      timing, handlers, closures, line: node.startPosition.row + 1,
      ...(target.task ? { task: target.task } : {}), ...(target.on ? { on: target.on } : {}), ...(target.name ? { name: target.name } : {}), ...(target.loop ? { loop: true } : {}), ...(scope ? { in: scope } : {}),
    })
  }

  const python = (node: Node): void => {
    if (node.type === 'decorator') {
      const call = node.namedChild(0)
      if (!call || !isCall(call)) return
      const name = last(calleeOf(call))
      const { positional, named } = argsOf(call)
      const decorated = node.parent?.childForFieldName('definition')
      const on = decorated ? symbolIds.get(decorated.id) : undefined
      if (!on) return
      if (name === 'scheduled_job' && !oneOff(positional[0])) add(node, trigger(positional[0], named), { on })
      else if (name === 'repeat_every') add(node, parts(named), { on })
      else if (name === 'periodic_task') add(node, timingOf(named.get('run_every') ?? positional[0]), { on })
      else if (name === 'cron_schedule') add(node, cron(constantText(positional[0])), { on })
      return
    }
    if (isCall(node)) {
      const callee = calleeOf(node)
      const name = last(callee)
      const { positional, named } = argsOf(node)
      if (name === 'add_job' && !oneOff(positional[1] ?? named.get('trigger'))) add(node, trigger(positional[1] ?? named.get('trigger'), named), { nodes: [positional[0] ?? named.get('func')] })
      else if (name === 'add_periodic_task') add(node, timingOf(positional[0]), { nodes: [positional[1]] })
      else if (name === 'do' && /(^|\.)every\(\)/.test(callee) && positional[0]) add(node, scheduleLibrary(node), { nodes: [positional[0]] })
      return
    }
    if (node.type === 'while_statement') loop(node, node.childForFieldName('condition'), /^(sleep|wait)$/, 1)
    if (node.type === 'assignment') {
      const name = last(text(node.childForFieldName('left')).replace(/\[['"](\w+)['"]\]$/, '.$1'))
      const right = node.childForFieldName('right')
      if (name === 'CRONJOBS' && right) for (const entry of children(right)) {
        const [when, what] = children(entry)
        if (when && what && isString(when) && isString(what)) add(entry, cron(unquote(when)), { task: unquote(what) })
      }
    }
    // Wherever Celery's beat schedule is written: an assignment, a setting, or a function that returns it.
    if (node.type === 'dictionary') beat(node)
  }

  /** Runs a single time at a set moment, so it has no interval. */
  const oneOff = (kind: Node | undefined): boolean => kind !== undefined && /^(['"]date['"]|(\w+\.)*DateTrigger\()/.test(kind.text)

  /** `'interval', minutes=5` · `'cron', hour=3` · `IntervalTrigger(minutes=5)` */
  const trigger = (kind: Node | undefined, named: Map<string, Node>): Timing => {
    if (kind && !isString(kind)) return timingOf(kind)
    const name = kind ? unquote(kind) : ''
    return name === 'cron' ? fields(named, '0') : parts(named)
  }

  const beat = (dictionary: Node): void => {
    for (const entry of children(dictionary)) {
      const body = entry.childForFieldName('value')
      if (entry.type !== 'pair' || body?.type !== 'dictionary') continue
      const get = (key: string) => children(body).find((p) => p.type === 'pair' && unquote(p.childForFieldName('key')!) === key)?.childForFieldName('value')
      const task = get('task')
      if (!task || !get('schedule')) continue
      if (isString(task)) add(entry, timingOf(get('schedule')), { task: unquote(task) })
      else add(entry, timingOf(get('schedule')), { nodes: [task.type === 'attribute' && /\.name$/.test(task.text) ? task.childForFieldName('object') : task] })
    }
  }

  /** `schedule.every(10).minutes.do(job)` · `schedule.every().day.at("10:30").do(job)` */
  const scheduleLibrary = (node: Node): Timing => {
    let count: number | undefined = 1
    let setting: string | undefined
    let unit: string | undefined
    let at: string | undefined
    for (let n: Node | null = node.childForFieldName('function'); n; ) {
      if (n.type === 'attribute') {
        const name = text(n.childForFieldName('attribute'))
        if (/^(seconds?|minutes?|hours?|days?|weeks?|(mon|tues|wednes|thurs|fri|satur|sun)day)$/.test(name)) unit = name
        n = n.childForFieldName('object')
      } else if (isCall(n)) {
        const name = last(calleeOf(n))
        const first = argsOf(n).positional[0]
        if (name === 'at' && first && isString(first)) at = unquote(first)
        if (name === 'every' && first) {
          const v = value(first)
          count = v.n
          setting = v.setting
        }
        n = n.childForFieldName('function')
      } else break
    }
    if (!unit) return {}
    const day = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'].indexOf(unit)
    const time = /^(\d{1,2}):(\d{2})/.exec(at ?? '')
    if (time && (day >= 0 || /^days?$/.test(unit)) && count === 1) return { cron: cronFields([String(Number(time[2])), String(Number(time[1])), '*', '*', day >= 0 ? String(day) : '*']) }
    const size = day >= 0 ? 604800 : unitSeconds(unit)!
    return { ...(count === undefined ? {} : { everySeconds: count * size }), ...(setting ? { setting, unitSeconds: size } : {}) }
  }

  const java = (node: Node): void => {
    if (node.type === 'annotation' && last(text(node.childForFieldName('name'))) === 'Scheduled') {
      const { named } = argsOf(node)
      const method = node.parent?.parent
      const on = method ? symbolIds.get(method.id) : undefined
      if (!on) return
      const unit = named.has('timeUnit') ? (unitSeconds(last(text(named.get('timeUnit')))) ?? 0.001) : 0.001
      const rate = named.get('fixedRate') ?? named.get('fixedDelay') ?? named.get('fixedRateString') ?? named.get('fixedDelayString')
      const expression = constantText(named.get('cron'))
      const quarkus = constantText(named.get('every'))
      const iso = rate && isString(rate) ? duration(unquote(rate)) : undefined
      add(node, expression !== undefined ? cron(expression) : quarkus !== undefined ? (duration(quarkus) ?? cron(quarkus)) : (iso ?? every(rate, unit)), { on })
      return
    }
    if (node.type === 'method_invocation') {
      const name = text(node.childForFieldName('name'))
      const { positional } = argsOf(node)
      if (/^schedule(AtFixedRate|WithFixedDelay)$/.test(name) && positional.length >= 3) {
        // ScheduledExecutorService takes a unit; java.util.Timer always uses milliseconds.
        const unit = positional[3] ? (unitSeconds(last(positional[3].text)) ?? 1) : 0.001
        add(node, every(positional[2], unit), { nodes: [positional[0]] })
      } else if (name === 'schedule' && positional.length === 3 && !/TimeUnit|SECONDS|MINUTES|HOURS|DAYS/.test(positional[2]!.text)) add(node, every(positional[2], 0.001), { nodes: [positional[0]] })
      else if (name === 'newJob' && positional[0]) add(node, quartz(node), { nodes: [positional[0]] })
      return
    }
    if (node.type === 'while_statement') loop(node, node.childForFieldName('condition'), /^sleep$/, 0.001)
  }

  /** Quartz declares the job and its trigger separately; use the timing next to it, or the only one in the file. */
  const quartz = (job: Node): Timing => {
    let scope: Node = job
    while (scope.parent && !/^(method_declaration|constructor_declaration|program)$/.test(scope.type)) scope = scope.parent
    const timings = (under: Node): Timing[] => allCalls(under).flatMap((c) => {
      const name = last(calleeOf(c))
      const first = argsOf(c).positional[0]
      const unit = /^(?:with)?(?:Interval|repeat)(?:In|Every|(?=Secondly|Minutely|Hourly))?(Seconds|Minutes|Hours|Milliseconds)?/.exec(name)?.[1]
      if (name === 'cronSchedule') return [cron(constantText(first))]
      return unit && first ? [every(first, unitSeconds(unit) ?? 1)] : []
    })
    const near = timings(scope)
    if (near.length === 1) return near[0]!
    const all = timings(root)
    return all.length === 1 ? all[0]! : {}
  }
  const allCalls = (node: Node): Node[] => children(node).flatMap((c) => [...(isCall(c) ? [c] : []), ...allCalls(c)])

  /** `while True: …; sleep(60)`. Waiting to retry, polling the `schedule` library, and streaming answers are not jobs. */
  const loop = (node: Node, condition: Node | null, sleeps: RegExp, unit: number): void => {
    const when = text(condition).replace(/^\(|\)$/g, '').trim()
    if (!/^(True|1|true|(self\.|this\.)?_?(is_?)?running(\.get\(\))?|not .*(is_set|stop|shutdown|cancel).*|!.*(isInterrupted|stop|shutdown|closed).*)$/i.test(when)) return
    const body = node.childForFieldName('body')
    if (!body) return
    const inside = within(body)
    const forever = /^(True|1)$/i.test(when)
    if (inside.some((n) => /^yield/.test(n.type) || (forever && (n.type === 'return_statement' || (n.type === 'break_statement' && !inLoop(n, body)))))) return
    const calls = inside.filter(isCall)
    if (calls.some((c) => /(^|\.)(run_pending|send_json|send_text|receive_text|accept|poll|getMessage|get_message|receive_message|blpop|brpop)$/.test(calleeOf(c)))) return
    const pauses = calls.filter((c) => sleeps.test(last(calleeOf(c))) && !inHandler(c, body) && argsOf(c).positional.length === 1)
    const pause = pauses[pauses.length - 1]
    if (!pause) return
    // A server that only sleeps to stay alive does no work here.
    const work = calls.filter((c) => c !== pause && !/^(print|exit|stop|now|time|format|println)$|^(log|logger|logging|System)\b/i.test(calleeOf(c)) && !/(^|\.)(log|logger|logging)\.\w+$/i.test(calleeOf(c)))
    if (work.length === 0) return
    const on = scopeOf(node)
    const one = every(argsOf(pause).positional[0], unit)
    // `for _ in range(60): sleep(1)` waits a minute in small steps, to stop quickly.
    let repeat: Node | null = pause.parent
    while (repeat && repeat.id !== body.id && repeat.type !== 'for_statement') repeat = repeat.parent
    const range = repeat && repeat.id !== body.id ? repeat.childForFieldName('right') : null
    const times = range && isCall(range) && calleeOf(range) === 'range' && argsOf(range).positional.length === 1 ? (value(argsOf(range).positional[0]).n ?? 1) : 1
    const timing: Timing = one.everySeconds === undefined ? one : { ...one, everySeconds: one.everySeconds * times }
    // Shorter pauses are a program waiting for something, not work on a schedule.
    if (!timing.setting && (timing.everySeconds ?? 0) < 1) return
    add(node, timing, on ? { on, loop: true } : { nodes: work, loop: true })
  }
  const under = (types: RegExp) => (node: Node, until: Node): boolean => {
    for (let at = node.parent; at && at.id !== until.id; at = at.parent) if (types.test(at.type)) return true
    return false
  }
  const inHandler = under(/^(except_clause|catch_clause)$/)
  const inLoop = under(/^(while_statement|for_statement|enhanced_for_statement|do_statement|switch_expression)$/)

  const collect = (node: Node): void => {
    if (node.type === 'assignment' || node.type === 'variable_declarator') {
      const name = last(text(node.childForFieldName('left') ?? node.childForFieldName('name')))
      const right = node.childForFieldName('right') ?? node.childForFieldName('value')
      if (right && /^\w+$/.test(name) && !constants.has(name)) constants.set(name, right)
    }
    children(node).forEach(collect)
  }
  const visit = (node: Node): void => {
    if (language === 'python') python(node)
    else java(node)
    children(node).forEach(visit)
  }
  collect(root)
  visit(root)
  return found
}

/** `10s`, `5m`, `PT15M` */
function duration(raw: string): Timing | undefined {
  const simple = /^(\d+)\s*(ms|s|m|h|d)$/i.exec(raw)
  if (simple) return { everySeconds: Number(simple[1]) * { ms: 0.001, s: 1, m: 60, h: 3600, d: 86400 }[simple[2]!.toLowerCase() as 'ms' | 's' | 'm' | 'h' | 'd'] }
  const iso = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/i.exec(raw)
  if (!iso || raw.length < 3) return undefined
  return { everySeconds: Number(iso[1] ?? 0) * 86400 + Number(iso[2] ?? 0) * 3600 + Number(iso[3] ?? 0) * 60 + Number(iso[4] ?? 0) }
}
