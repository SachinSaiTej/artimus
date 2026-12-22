/** Prefixed, collision-resistant ids for persisted entities. */
export const PROJECT_PREFIX = 'proj'
export const ARCHITECTURE_PREFIX = 'arch'
export const VERSION_PREFIX = 'ver'
export const RUN_PREFIX = 'run'

export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID()}`
}

export function nowIso(): string {
  return new Date().toISOString()
}

/** Deep clone so callers can never mutate stored state through a returned reference. */
export function clone<T>(value: T): T {
  return structuredClone(value)
}
