/** What the text beside the diagram leaves out, and puts back. Pure. */
import type { AalDocument } from '@artimus/aal-spec'

/** Read from code, often thousands of lines, and not something to edit by hand. */
const CODE_NOTES: Record<string, string> = { flows: 'API paths', codeMap: 'classes' }

export interface CodeNotes {
  values: Record<string, unknown>
  names: string[]
}

export function withoutCodeNotes(doc: AalDocument): { shown: AalDocument; hidden: CodeNotes } {
  const hidden: CodeNotes = { values: {}, names: [] }
  const metadata = { ...doc.metadata }
  for (const [key, name] of Object.entries(CODE_NOTES)) {
    if (!(key in metadata)) continue
    hidden.values[key] = metadata[key]
    hidden.names.push(name)
    delete metadata[key]
  }
  return { shown: { ...doc, metadata }, hidden }
}

export const withCodeNotes = (doc: AalDocument, hidden: CodeNotes): AalDocument => ({ ...doc, metadata: { ...doc.metadata, ...hidden.values } })

/** Key order and spacing do not count. */
export function changedText(a: AalDocument, b: AalDocument): boolean {
  return canonical(a) !== canonical(b)
}
const canonical = (value: unknown): string =>
  JSON.stringify(value, (_key, v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([x], [y]) => (x < y ? -1 : 1))) : v))
