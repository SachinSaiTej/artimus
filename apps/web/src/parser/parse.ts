import type { ArchitectureModel } from '@/types'
import { architectureSchema } from './schema'

/**
 * The Parser layer: the one place that turns untrusted `unknown` input into a
 * trusted ArchitectureModel. It runs in two stages:
 *   1. Structural validation (Zod) — types, required fields, enums.
 *   2. Semantic validation — cross-references that Zod can't express:
 *      duplicate ids (fatal) and dangling edges / groups (non-fatal warnings).
 *
 * The result is a discriminated union so callers handle success and failure
 * explicitly — no throwing across the boundary.
 */

export interface ParseIssue {
  /** Dotted path to the offending value, e.g. `nodes.2.label`. */
  path: string
  message: string
}

export interface ArchitectureParseError {
  message: string
  issues: ParseIssue[]
}

export type ParseResult =
  | { ok: true; model: ArchitectureModel; warnings: ParseIssue[] }
  | { ok: false; error: ArchitectureParseError }

export function parseArchitecture(input: unknown): ParseResult {
  const structural = architectureSchema.safeParse(input)
  if (!structural.success) {
    return {
      ok: false,
      error: {
        message: 'Architecture JSON failed validation.',
        issues: structural.error.issues.map((issue) => ({
          path: issue.path.join('.') || '(root)',
          message: issue.message,
        })),
      },
    }
  }

  // Zod guarantees runtime shape; the cast bridges Zod's inferred type (with
  // its metadata catchall intersections) to our hand-authored model interface.
  const model = structural.data as ArchitectureModel

  const errors: ParseIssue[] = []
  const warnings: ParseIssue[] = []

  collectDuplicateIdErrors(model, errors)
  collectReferenceWarnings(model, warnings)

  if (errors.length > 0) {
    return {
      ok: false,
      error: { message: 'Architecture model is semantically invalid.', issues: errors },
    }
  }

  return { ok: true, model, warnings }
}

function collectDuplicateIdErrors(
  model: ArchitectureModel,
  errors: ParseIssue[],
): void {
  const seenNodes = new Set<string>()
  model.nodes.forEach((node, i) => {
    if (seenNodes.has(node.id)) {
      errors.push({ path: `nodes.${i}.id`, message: `Duplicate node id "${node.id}".` })
    }
    seenNodes.add(node.id)
  })

  const seenEdges = new Set<string>()
  model.edges.forEach((edge, i) => {
    if (seenEdges.has(edge.id)) {
      errors.push({ path: `edges.${i}.id`, message: `Duplicate edge id "${edge.id}".` })
    }
    seenEdges.add(edge.id)
  })
}

function collectReferenceWarnings(
  model: ArchitectureModel,
  warnings: ParseIssue[],
): void {
  const nodeIds = new Set(model.nodes.map((node) => node.id))

  model.edges.forEach((edge, i) => {
    if (!nodeIds.has(edge.from)) {
      warnings.push({
        path: `edges.${i}.from`,
        message: `Edge "${edge.id}" references unknown node "${edge.from}"; it will not be rendered.`,
      })
    }
    if (!nodeIds.has(edge.to)) {
      warnings.push({
        path: `edges.${i}.to`,
        message: `Edge "${edge.id}" references unknown node "${edge.to}"; it will not be rendered.`,
      })
    }
  })

  model.groups?.forEach((group, gi) => {
    group.nodeIds.forEach((id, ni) => {
      if (!nodeIds.has(id)) {
        warnings.push({
          path: `groups.${gi}.nodeIds.${ni}`,
          message: `Group "${group.id}" references unknown node "${id}".`,
        })
      }
    })
  })
}
