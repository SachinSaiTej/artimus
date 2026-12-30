/** Where the user is inside the code of a design. Part of the address, so refresh and the browser's Back work. */

export type CodeLocation =
  /** A service, one of its classes, or one method. */
  | { view: 'code'; architecture: string; component: string; unit?: string; method?: string }
  /** What an API or job sets off, call by call. */
  | { view: 'sequence'; architecture: string; flow: string }

export function codePath(at: CodeLocation): string {
  const parts = at.view === 'sequence' ? [at.flow] : [at.component, at.unit, at.unit && at.method]
  return `/${at.view}/${[at.architecture, ...parts].filter((p): p is string => Boolean(p)).map(encodeURIComponent).join('/')}`
}

/** The class view is one level, whichever of its methods is chosen. */
export const levelPath = (at: CodeLocation): string => codePath(at.view === 'code' && at.method ? { ...at, method: undefined } : at)

export function parseCodePath(path: string): CodeLocation | undefined {
  const [, view, ...raw] = path.split('/')
  let parts: string[]
  try {
    parts = raw.map(decodeURIComponent)
  } catch {
    return undefined
  }
  const [architecture, second, unit, method] = parts
  if (!architecture || !second) return undefined
  if (view === 'sequence' && parts.length === 2) return { view, architecture, flow: second }
  if (view !== 'code' || parts.length > 4) return undefined
  return { view, architecture, component: second, ...(unit ? { unit } : {}), ...(unit && method ? { method } : {}) }
}

/** Ids of the boxes a level is entered through. Kept here so that the app shell need not load the diagrams. */
export const serviceNode = (architecture: string): string => `service:${architecture}`
export const unitNode = (unit: string): string => `unit:${unit}`

/** One level up, or null when that is the diagram itself. */
export function outOf(at: CodeLocation): CodeLocation | null {
  if (at.view === 'sequence' || !at.unit) return null
  const { architecture, component, unit } = at
  return { view: 'code', architecture, component, ...(at.method ? { unit } : {}) }
}
