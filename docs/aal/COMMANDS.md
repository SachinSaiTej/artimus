# AAL Command Interface

The **only** path through which an AAL document changes — used by the editor
today and by ingestion, and by AI later.
Source: `packages/aal-spec/src/commands.ts`; tests: `packages/aal-spec/test/commands.test.ts`.

```ts
import { applyCommand } from '@artimus/aal-spec'

const result = applyCommand(doc, { op: 'updateComponent', id: 'orders-db', patch: { config: { capacityRps: 2000 } } })
if (result.ok) doc = result.doc       // result.issues: full check of the new doc (warnings, pre-existing errors)
else showWhy(result.issues)           // result.doc is the untouched input
```

## Contract

- **Pure & deterministic.** Never mutates its input. Callers supply every new id
  (`component.id`, `connection.id`, `newId`), so replaying the same commands on the
  same document yields the same result.
- **Plain data.** Commands are JSON-serialisable (discriminated on `op`) — they can be
  logged, replayed, diffed, or emitted by a model as a tool call.
- **All-or-nothing.** On rejection the original document is returned with the issues.
- **Rejected when** the command references a missing entity
  (`COMMAND_UNKNOWN_ENTITY`) or **introduces** an error the document did not already
  have — structural (`AAL_SCHEMA_INVALID`, e.g. empty name, negative capacity,
  non-integer retries) or semantic (`DUPLICATE_*_ID`, `DANGLING_CONNECTION_*`,
  `SCENARIO_BAD_ENTRY`, …). See `VALIDATION_RULES.md`.
- **Pre-existing errors never block unrelated edits** (they stay reported in
  `issues`), and an edit that *fixes* an error is always accepted. Warnings never block.
- **Patches:** in `config` / `metadata` / `overrides`, a key set to `undefined` or
  `null` is deleted; any other value replaces it. `protocol`, `description`,
  `workload`, `durationSeconds`, `seed` are removed with `null`.

Integrity is checked by `checkAalDocument(doc)` = Zod structural check + semantic
`validateAalDocument`. Structural messages name entities by id (`component "db".config.capacityRps: …`),
not array index, so an issue keeps its identity when other entities are added/removed.

## Operations (v1)

| `op` | Fields | Notes |
|---|---|---|
| `addComponent` | `component` | Build with `createComponent(type, position, id, existingNames)`. |
| `updateComponent` | `id`, `patch: { name?, type?, product?, config?, metadata? }` | `product: null` goes back to "not decided". |
| `moveComponent` | `id`, `position` | The editor keeps live positions in the canvas and folds them in on save/undo/export; ingestion/AI use this. |
| `removeComponent` | `id` | Cascades: its connections (from request types too) and group memberships. Rejected if a scenario enters traffic there. |
| `duplicateComponents` | `items: [{ sourceId, newId }]` | Unique names (`Service 2`), offset by `DUPLICATE_OFFSET`; connections not copied. Copies are in the same region or zones. |
| `connect` | `connection` | Endpoints must exist. |
| `updateConnection` | `id`, `patch: { type?, protocol?, config?, metadata? }` | |
| `disconnect` | `id` | |
| `addScenario` / `updateScenario` / `removeScenario` | `scenario` / `id, patch` / `id` | |
| `setRequestTypes` | `requestTypes: AalRequestType[]` | Replaces the whole list; empty removes it. |
| `addGroup` | `group` | A region or zone has a `kind`. |
| `updateGroup` | `id`, `patch: { name?, parentId?, cloud?, position?, size?, metadata? }` | `parentId: null` takes a zone out of its region. `cloud: null` uses the design's cloud. |
| `removeGroup` | `id` | Its components stay; the zones of a removed region stand on their own, and standby copies in it are removed. |
| `placeComponent` | `id`, `groupIds` | Puts the component into exactly these regions and zones. Logical groups are untouched. |
| `setNetwork` | `network: AalNetwork \| null` | `null` goes back to the defaults. |
| `setCloud` | `cloud: 'aws' \| 'gcp' \| 'azure' \| null` | `null` goes back to "not decided". |
| `updateMetadata` | `patch` | Notes on the whole design, such as dismissed design checks. `null` deletes a key. |
| `updateSystem` | `patch: { name?, description? }` | |
| `replaceDocument` | `document` | The whole design at once, for a design edited as text. Parse the text first. |
| `batch` | `commands: AalCommand[]` | Applied in order; only the **final** state is checked, so intermediate inconsistency (connect-before-add) is fine. Nestable. |

## In the editor

`EditorApp.dispatch(command)` is the single edit path: `applyCommand` → on success
record one undo step, commit, mark dirty; **no-op results (unchanged document) are
skipped** so re-committing an unchanged field never creates an undo step; on rejection
nothing changes and a banner explains why. Canvas deletion runs as one `batch` in
React Flow's `onBeforeDelete`, so a refused delete never removes nodes visually.
Remaining `docRef` assignments are whole-state replacements (load, undo/redo restore,
save result, snapshot restore), not edits.
