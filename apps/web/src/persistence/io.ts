/**
 * Import/export of architectures as AAL JSON. Import validates through the AAL
 * parser before anything is persisted ("never silently discard invalid data"),
 * so callers get structured issues rather than a half-imported document.
 */
import {
  parseAalDocument,
  serializeAalDocument,
  type AalDocument,
  type ValidationIssue,
} from '@artimus/aal-spec'

export function exportArchitectureJson(aal: AalDocument): string {
  return serializeAalDocument(aal)
}

/** Download filename for an exported document: `<slug>.aal.json`, slug from system name → id. */
export function exportFileName(aal: AalDocument, extension = 'aal.json'): string {
  const slug = (raw: string) =>
    raw
      .normalize('NFKD')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80)
  const base = slug(aal.system.name) || slug(aal.system.id) || 'architecture'
  return `${base}.${extension}`
}

export type AalImportResult =
  | { ok: true; aal: AalDocument; warnings: ValidationIssue[] }
  | { ok: false; errors: ValidationIssue[]; warnings: ValidationIssue[] }

/** Parse + validate AAL JSON text. Malformed JSON and invalid AAL both fail cleanly. */
export function parseAalText(text: string): AalImportResult {
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch (error) {
    return {
      ok: false,
      errors: [
        {
          severity: 'error',
          code: 'INVALID_JSON',
          message: `Invalid JSON: ${(error as Error).message}`,
          entityIds: [],
        },
      ],
      warnings: [],
    }
  }

  const result = parseAalDocument(json)
  if (result.ok) return { ok: true, aal: result.document, warnings: result.warnings }
  return { ok: false, errors: result.errors, warnings: result.warnings }
}
