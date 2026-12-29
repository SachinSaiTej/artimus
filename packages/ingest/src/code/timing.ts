/** How often a job runs, and how to say it in plain words. */
export interface Timing {
  everySeconds?: number
  /** As written: five fields, or six/seven with seconds (Spring, Quartz). */
  cron?: string
  /** Setting that decides it; the values above are then its default, if there is one. */
  setting?: string
  /** What one unit of the setting's value means. */
  unitSeconds?: number
}

export function unitSeconds(name: string): number | undefined {
  const units: Record<string, number> = { millisecond: 0.001, milli: 0.001, second: 1, minute: 60, hour: 3600, day: 86400, week: 604800 }
  return units[name.toLowerCase().replace(/s$/, '')]
}

export const cronFields = (fields: readonly string[]): string => fields.map((f) => f.replace(/\s+/g, '')).join(' ')

const count = (n: number, unit: string): string => (n === 1 ? `every ${unit}` : `every ${Number(n.toFixed(2))} ${unit}s`)

export function describeInterval(seconds: number): string {
  if (seconds < 1) return `every ${Math.round(seconds * 1000)} ms`
  for (const [size, unit] of [[604800, 'week'], [86400, 'day'], [3600, 'hour'], [60, 'minute']] as const) if (seconds >= size && seconds % size === 0) return count(seconds / size, unit)
  return seconds > 120 ? `every ${Math.floor(seconds / 60)} min ${Math.round(seconds % 60)} s` : count(seconds, 'second')
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const NICKNAMES: Record<string, string> = { '@yearly': 'every year', '@annually': 'every year', '@monthly': 'every month', '@weekly': 'every week', '@daily': 'every day at 00:00', '@midnight': 'every day at 00:00', '@hourly': 'every hour' }

/** Plain words for the common shapes; anything unusual is shown as written rather than guessed. */
export function describeCron(expression: string): string {
  const raw = expression.trim()
  if (NICKNAMES[raw]) return NICKNAMES[raw]!
  const asWritten = `cron ${raw}`
  const all = raw.replace(/\?/g, '*').split(/\s+/)
  const withSeconds = all.length === 6 || all.length === 7
  if (all.length !== 5 && !withSeconds) return asWritten
  if (all.length === 7 && all[6] !== '*') return asWritten
  const [second, minute, hour, date, month, weekday] = (withSeconds ? all : ['0', ...all]) as [string, string, string, string, string, string]
  // Spring writes `0/5`, most others `*/5`.
  const step = (field: string): number | undefined => (field === '*' ? 1 : Number(/^(?:\*|0)\/(\d+)$/.exec(field)?.[1]) || undefined)
  const number = (field: string): number | undefined => (/^\d+$/.test(field) ? Number(field) : undefined)
  const anyDay = date === '*' && month === '*' && weekday === '*'
  if (anyDay && minute === '*' && hour === '*' && step(second)) return describeInterval(step(second)!)
  if (number(second) === undefined) return asWritten
  if (anyDay && hour === '*' && step(minute)) return describeInterval(step(minute)! * 60)
  const m = number(minute)
  if (m === undefined) return asWritten
  if (anyDay && step(hour)) return `${describeInterval(step(hour)! * 3600)}${m ? ` at :${String(m).padStart(2, '0')}` : ''}`
  const h = number(hour)
  if (h === undefined) return asWritten
  const at = `at ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
  if (anyDay) return `every day ${at}`
  if (month !== '*') return asWritten
  if (date === '*') {
    if (/^mon-fri$/i.test(weekday) || (weekday === '1-5' && !withSeconds)) return `Monday to Friday ${at}`
    const named = DAYS.find((d) => d.slice(0, 3).toLowerCase() === weekday.toLowerCase())
    // Quartz counts days from 1 = Sunday, everyone else from 0 = Sunday, so a number with seconds is ambiguous.
    const day = named ?? (withSeconds ? undefined : DAYS[number(weekday) === 7 ? 0 : (number(weekday) ?? -1)])
    return day ? `every ${day} ${at}` : asWritten
  }
  const d = number(date)
  return weekday === '*' && d !== undefined ? `day ${d} of every month ${at}` : asWritten
}

/** AWS schedule expressions: `rate(5 minutes)`, `cron(0 12 * * ? *)` (minute first, year last). */
export function describeAwsSchedule(expression: string): string {
  const rate = /^rate\((\d+)\s+(\w+)\)$/.exec(expression)
  const unit = rate ? unitSeconds(rate[2]!) : undefined
  if (rate && unit) return describeInterval(Number(rate[1]) * unit)
  const cron = /^cron\((.+)\)$/.exec(expression)?.[1]?.trim().split(/\s+/)
  // AWS counts weekdays from 1 = Sunday; numbers are left as written instead of being misread.
  if (cron?.length === 6 && cron[5] === '*' && !/\d/.test(cron[4]!)) return describeCron(cron.slice(0, 5).join(' '))
  return expression
}

/** `every 5 minutes`, or an honest "not known" when the code does not say. */
export function describeTiming(timing: Timing): string {
  const known = timing.cron ? describeCron(timing.cron) : timing.everySeconds !== undefined ? describeInterval(timing.everySeconds) : undefined
  if (timing.setting) return known ? `${known} (default; set by ${timing.setting})` : `timing set by ${timing.setting}`
  return known ?? 'timing not known'
}

/** Use the value from a configuration file when the setting is there. */
export function withConfig(timing: Timing, valueOf: (key: string) => string | undefined): Timing {
  const configured = timing.setting ? valueOf(timing.setting)?.trim() : undefined
  if (!configured) return timing
  const n = Number(configured)
  if (Number.isFinite(n)) return { everySeconds: n * (timing.unitSeconds ?? 1) }
  return /^@|\s/.test(configured) ? { cron: configured } : timing
}
