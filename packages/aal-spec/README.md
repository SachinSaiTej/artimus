# @artimus/aal-spec

**Artimus Architecture Language (AAL) v1** — the canonical, versioned
representation of a system architecture. The visual editor is an *interface* for
editing AAL; AAL is the source of truth.

`src/` holds the schema (Zod) and types, the component catalogue, parsing, validation, commands
(`applyCommand`), and the diff. A JSON Schema is generated from it.

Tutorial: `LEARNME.md`. Reference: `docs/aal/`.
