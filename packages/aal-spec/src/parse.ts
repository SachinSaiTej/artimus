/**
 * The single entry point from `unknown` to a trusted AAL document: structural
 * validation (Zod) followed by semantic validation. Returns a discriminated union
 * so callers handle failure explicitly and never operate on a half-valid model.
 */
import { aalDocumentSchema } from './schema'
import type { AalDocument } from './types'
import { hasErrors, validateAalDocument, type ValidationIssue } from './validate'

export type AalParseResult =
  | { ok: true; document: AalDocument; warnings: ValidationIssue[] }
  | { ok: false; document: null; errors: ValidationIssue[]; warnings: ValidationIssue[] }

export function parseAalDocument(input: unknown): AalParseResult {
  const structural = aalDocumentSchema.safeParse(input)

  if (!structural.success) {
    const errors: ValidationIssue[] = structural.error.issues.map((issue) => ({
      severity: 'error',
      code: 'AAL_SCHEMA_INVALID',
      message: `${issue.path.join('.') || '(root)'}: ${issue.message}`,
      entityIds: [],
    }))
    return { ok: false, document: null, errors, warnings: [] }
  }

  // Zod output carries defaults applied; the public contract is AalDocument.
  const document = structural.data as AalDocument
  const issues = validateAalDocument(document)
  const errors = issues.filter((i) => i.severity === 'error')
  const warnings = issues.filter((i) => i.severity === 'warning')

  if (hasErrors(issues)) {
    return { ok: false, document: null, errors, warnings }
  }
  return { ok: true, document, warnings }
}
