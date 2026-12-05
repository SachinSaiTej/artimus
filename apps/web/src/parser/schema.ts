import { z } from 'zod'
import {
  EDGE_DIRECTIONS,
  EDGE_LINE_KINDS,
  NODE_STATUSES,
  NODE_TYPES,
} from '@/types'

/**
 * Zod schemas are the single runtime boundary where untrusted input becomes a
 * trusted ArchitectureModel. Nothing downstream re-validates. The named
 * metadata keys are validated; `.catchall(z.unknown())` preserves unrecognized
 * keys so the model stays forward-compatible (mirrors the `[key: string]:
 * unknown` index signatures on the TypeScript types).
 */

const nodeMetadataSchema = z
  .object({
    technology: z.string().optional(),
    environment: z.string().optional(),
    cloudProvider: z.string().optional(),
    description: z.string().optional(),
    status: z.enum(NODE_STATUSES).optional(),
    tags: z.array(z.string()).optional(),
  })
  .catchall(z.unknown())

const edgeMetadataSchema = z
  .object({
    protocol: z.string().optional(),
    description: z.string().optional(),
    async: z.boolean().optional(),
    tags: z.array(z.string()).optional(),
  })
  .catchall(z.unknown())

const groupMetadataSchema = z
  .object({
    description: z.string().optional(),
    color: z.string().optional(),
  })
  .catchall(z.unknown())

const architectureMetadataSchema = z
  .object({
    name: z.string().optional(),
    version: z.string().optional(),
    description: z.string().optional(),
  })
  .catchall(z.unknown())

const edgeStyleSchema = z.object({
  line: z.enum(EDGE_LINE_KINDS).optional(),
  direction: z.enum(EDGE_DIRECTIONS).optional(),
  color: z.string().optional(),
})

export const nodeSchema = z.object({
  id: z.string().min(1, 'Node id must be a non-empty string'),
  type: z.enum(NODE_TYPES),
  label: z.string().min(1, 'Node label must be a non-empty string'),
  x: z.number().finite(),
  y: z.number().finite(),
  width: z.number().positive().optional(),
  height: z.number().positive().optional(),
  metadata: nodeMetadataSchema.optional(),
})

export const edgeSchema = z.object({
  id: z.string().min(1, 'Edge id must be a non-empty string'),
  from: z.string().min(1),
  to: z.string().min(1),
  label: z.string().optional(),
  style: edgeStyleSchema.optional(),
  metadata: edgeMetadataSchema.optional(),
})

export const groupSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  nodeIds: z.array(z.string().min(1)),
  metadata: groupMetadataSchema.optional(),
})

/**
 * Full model schema. Structural validation only; semantic checks that need
 * cross-references (dangling edges, duplicate ids) run in the parser so they
 * can be surfaced as graded errors/warnings rather than opaque Zod issues.
 */
export const architectureSchema = z.object({
  nodes: z.array(nodeSchema),
  edges: z.array(edgeSchema),
  groups: z.array(groupSchema).optional(),
  metadata: architectureMetadataSchema.optional(),
})

export type RawArchitecture = z.infer<typeof architectureSchema>
