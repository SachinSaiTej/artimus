# AAL Validation Rules (v1)

Validation runs in two stages. Source of truth:
[`parse.ts`](../../packages/aal-spec/src/parse.ts) + [`validate.ts`](../../packages/aal-spec/src/validate.ts).

1. **Structural** (Zod, `schema.ts`) — shape, required fields, types, defaults.
   Any structural failure is reported as `AAL_SCHEMA_INVALID` and parsing stops.
2. **Semantic** (`validate.ts`) — cross-entity rules over a structurally-valid
   document.

Every issue is `{ severity, code, message, entityIds }`. An **error** makes
`parseAalDocument` return `ok: false`; a **warning** is informational and never
blocks (so creative/in-progress designs aren't obstructed).

## Codes

| Code | Severity | Trigger | `entityIds` |
|---|---|---|---|
| `AAL_SCHEMA_INVALID` | error | Document fails structural (Zod) validation | `[]` (message names the path) |
| `AAL_UNSUPPORTED_VERSION` | error | `aalVersion` is not a supported version (`1.0`, `1.1`, `1.2`, `1.3`, `1.4`, `1.5`) | `[]` |
| `DUPLICATE_COMPONENT_ID` | error | Two components share an `id` | `[id]` |
| `DUPLICATE_CONNECTION_ID` | error | Two connections share an `id` | `[id]` |
| `DANGLING_CONNECTION_SOURCE` | error | `connection.from` is not a component id | `[connectionId, from]` |
| `DANGLING_CONNECTION_TARGET` | error | `connection.to` is not a component id | `[connectionId, to]` |
| `SCENARIO_BAD_ENTRY` | error | A scenario's `workload.entryComponentId` is not a component (message names the scenario) | `[scenarioId, entryId]` |
| `DUPLICATE_REQUEST_TYPE_ID` | error | Two request types share an id | `[typeId]` |
| `REQUEST_TYPE_MISSING_CONNECTION` | warning | A request type uses a connection that does not exist | `[typeId, ...connectionIds]` |
| `UNKNOWN_COMPONENT_TYPE` | warning | `component.type` is not in the catalogue (renders as fallback) | `[componentId]` |
| `ISOLATED_COMPONENT` | warning | A component has no connections (only checked when connections exist) | `[componentId]` |
| `INGEST_STALE` | warning | A component or connection has `metadata.ingest.stale = true`: re-ingest no longer found it in the source. Never deleted automatically | `[componentId]` or `[connectionId]` |
| `DANGLING_GROUP_MEMBER` | warning | A group references a missing component | `[groupId, componentId]` |
| `DUPLICATE_PLACE_ID` | error | A region or zone has the id of another one, or of a component | `[groupId]` |
| `PLACE_BAD_PARENT` | warning | A zone's `parentId` is not a region, or a region has one | `[groupId]` |
| `FEWER_COPIES_THAN_PLACES` | warning | A component is in more zones or regions than it has replicas | `[componentId]` |
| `STANDBY_BAD_REGION` | warning | A standby copy does nothing: its region does not exist, the component already runs there, or the component is in no region | `[componentId]` |

## Design notes

- **Dangling endpoints are errors** (referential integrity) but **stale group
  members and isolated nodes are warnings** — the latter are common mid-edit and
  shouldn't block saving or simulating.
- **Unknown component types are warnings, not errors** — forward-compatibility: a
  document authored against a newer catalogue still loads and round-trips.
- Codes are **stable** — the editor surfaces them, and the future AI explanation
  interface will consume them, so renaming a code is a breaking change.
- This is the structured output behind the requirement ("Return structured
  validation issues" with severity, stable code, message, and affected entity ids).

## Full check & the command layer

`checkAalDocument(doc)` = structural (Zod, `AAL_SCHEMA_INVALID`, entity-scoped
messages) + the semantic rules above. The editor's live validation and
`applyCommand` both use it. `applyCommand` also emits `COMMAND_UNKNOWN_ENTITY`
(error, `[id]`) when a command targets a missing component/connection/scenario.
See `COMMANDS.md`.

