import type { ProjectViewSettings } from './repository'

/** The same arrangement for a copied project, whose architectures have new ids. */
export function remapView(view: ProjectViewSettings, newIds: ReadonlyMap<string, string>): ProjectViewSettings {
  const remap = (value: unknown): unknown => {
    if (typeof value === 'string') {
      let text = value
      for (const [from, to] of newIds) text = text.replaceAll(from, to)
      return text
    }
    if (Array.isArray(value)) return value.map(remap)
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [remap(k), remap(v)]))
    return value
  }
  return remap(view) as ProjectViewSettings
}
