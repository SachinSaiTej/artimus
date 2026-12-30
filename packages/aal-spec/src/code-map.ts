/**
 * What is inside a service that was read from code: its classes, their methods, and
 * who calls whom. Stored in `metadata.codeMap` by the code reader. Holds names,
 * parameters, and line numbers, never source text. Documents can come from anywhere,
 * so the stored value is checked here and anything malformed is left out.
 */
import { z } from 'zod'
import type { AalDocument } from './types'

export const CODE_MAP_VERSION = 1

const reach = z.object({
  /** Component id: a database, another service, an outside system. */
  component: z.string(),
  /** `GET /products/{}`, `publish order.placed`, `save`. */
  label: z.string(),
  async: z.boolean().optional(),
  /** Where the work continues in another service of this document. */
  next: z.array(z.object({ component: z.string(), method: z.string() })).optional(),
})

const call = z.object({
  line: z.number(),
  /** Method ids. Several: the code does not say which one runs. */
  to: z.array(z.string()).optional(),
  reach: reach.optional(),
  /** What could not be followed, in plain words. */
  gap: z.string().optional(),
})

const method = z.object({
  id: z.string().min(1),
  name: z.string(),
  params: z.array(z.object({ name: z.string(), type: z.string().optional() })).default([]),
  returns: z.string().optional(),
  line: z.number(),
  /** APIs, topics, and jobs it handles. */
  entry: z.array(z.string()).optional(),
  /** Declared without a body: another class implements it. */
  abstract: z.boolean().optional(),
  /** Comes from a library class, such as `save` of a Spring repository. */
  inherited: z.boolean().optional(),
  /** Getters, setters, and the like. */
  minor: z.boolean().optional(),
  calls: z.array(call).default([]),
})

const unit = z.object({
  id: z.string().min(1),
  name: z.string(),
  /** `file`: functions written outside any class. */
  kind: z.enum(['class', 'interface', 'enum', 'record', 'file']),
  /** `other`: the code does not show what it is for. */
  role: z.enum(['entry', 'logic', 'data', 'outside', 'other']),
  /** Not worth showing at first: holds data only, or sets the program up. */
  minor: z.enum(['data', 'config']).optional(),
  file: z.string(),
  line: z.number(),
  /** What it extends or implements; `unit` when that is part of the program. */
  bases: z.array(z.object({ name: z.string(), unit: z.string().optional() })).optional(),
  methods: z.array(method).default([]),
})

const service = z.object({
  /** Components this code runs as; the first is the service itself. */
  components: z.array(z.string()).min(1),
  language: z.string(),
  units: z.array(unit),
  /** Classes left out because there were too many. */
  dropped: z.number().optional(),
})

const codeMap = z.object({ version: z.literal(CODE_MAP_VERSION), services: z.array(z.unknown()) })

export type CodeReach = z.infer<typeof reach>
export type CodeCall = z.infer<typeof call>
export type CodeMethod = z.infer<typeof method>
export type CodeUnit = z.infer<typeof unit>
export type CodeUnitRole = CodeUnit['role']
export type CodeService = z.infer<typeof service>

/** The code of each service still in the diagram. References to things that are gone are dropped. */
export function readCodeMap(doc: AalDocument): CodeService[] {
  const stored = codeMap.safeParse(doc.metadata.codeMap)
  if (!stored.success) return []
  const ids = new Set(doc.components.map((c) => c.id))
  return stored.data.services.flatMap((raw) => {
    const parsed = service.safeParse(raw)
    if (!parsed.success) return []
    const components = parsed.data.components.filter((id) => ids.has(id))
    if (components.length === 0) return []
    const unitIds = new Set<string>()
    const methodIds = new Set<string>()
    const units = parsed.data.units.filter((u) => !unitIds.has(u.id) && unitIds.add(u.id)).map((u) => ({ ...u, methods: u.methods.filter((m) => !methodIds.has(m.id) && methodIds.add(m.id)) }))
    return [{
      ...parsed.data,
      components,
      units: units.map((u) => ({
        ...u,
        ...(u.bases ? { bases: u.bases.map((b) => (b.unit && !unitIds.has(b.unit) ? { name: b.name } : b)) } : {}),
        methods: u.methods.map((m) => ({ ...m, calls: m.calls.flatMap((c) => checkedCall(c, ids, methodIds)) })),
      })),
    }]
  })
}

function checkedCall(c: CodeCall, components: ReadonlySet<string>, methods: ReadonlySet<string>): CodeCall[] {
  const to = c.to?.filter((id) => methods.has(id))
  const reached = c.reach && components.has(c.reach.component) ? c.reach : undefined
  if (!to?.length && !reached && !c.gap) return []
  return [{ line: c.line, ...(to?.length ? { to } : {}), ...(reached ? { reach: reached } : {}), ...(c.gap ? { gap: c.gap } : {}) }]
}
