/**
 * Full integrity check of an in-memory AAL document: structural (Zod schema)
 * + semantic (`validateAalDocument`). `parseAalDocument` gates `unknown` input;
 * this checks a document that is already typed but may have been edited into
 * an invalid state (e.g. negative capacity, empty name) — the command layer
 * uses it to reject bad edits from humans, ingestion, or AI alike.
 *
 * Structural messages name entities by id rather than array index, so an issue
 * keeps the same identity when unrelated entities are added or removed.
 */
import { aalDocumentSchema } from './schema'
import type { AalDocument } from './types'
import { validateAalDocument, type ValidationIssue } from './validate'

const COLLECTIONS = ['components', 'connections', 'groups', 'scenarios', 'requestTypes'] as const

export function checkAalDocument(doc: AalDocument): ValidationIssue[] {
  return [...structuralIssues(doc), ...validateAalDocument(doc)]
}

function structuralIssues(doc: AalDocument): ValidationIssue[] {
  const result = aalDocumentSchema.safeParse(doc)
  if (result.success) return []
  return result.error.issues.map((issue) => {
    const { label, entityIds } = describePath(doc, issue.path)
    return {
      severity: 'error',
      code: 'AAL_SCHEMA_INVALID',
      message: `${label}: ${issue.message}`,
      entityIds,
    }
  })
}

function describePath(
  doc: AalDocument,
  path: readonly PropertyKey[],
): { label: string; entityIds: string[] } {
  const [head, index, ...rest] = path
  const collection = COLLECTIONS.find((c) => c === head)
  if (collection && typeof index === 'number') {
    const entity = doc[collection]?.[index] as { id?: unknown } | undefined
    const id = typeof entity?.id === 'string' && entity.id ? entity.id : `#${index}`
    const singular = collection === 'requestTypes' ? 'request type' : collection.slice(0, -1)
    const tail = rest.map(String).join('.')
    return {
      label: `${singular} "${id}"${tail ? `.${tail}` : ''}`,
      entityIds: typeof entity?.id === 'string' && entity.id ? [entity.id] : [],
    }
  }
  return { label: path.map(String).join('.') || '(root)', entityIds: [] }
}
