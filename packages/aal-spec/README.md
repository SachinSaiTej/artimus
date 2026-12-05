# @artimus/aal-spec

**Artimus Architecture Language (AAL) v1** — the canonical, versioned
representation of a system architecture. The visual editor is an *interface* for
editing AAL; AAL is the source of truth.

Planned contents (Milestone 1):
- `schema/` — JSON Schema for AAL v1
- `src/` — TypeScript types + Zod schemas, parser/serializer
- `fixtures/valid/`, `fixtures/invalid/` — example documents
- versioning & migration policy

Carried over from `apps/web`: the existing `types/`, `parser/` (Zod pipeline),
and `models/` are the precursor to this package and will be lifted/evolved here.

Status: **placeholder** — not yet implemented.
