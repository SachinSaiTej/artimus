# AAL — Artimus Architecture Language, v1

AAL is the **canonical, versioned representation of a system architecture**. The
visual editor is an *interface* for editing AAL; AAL — not the diagram — is the
source of truth. AAL is deliberately **vendor-neutral and presentation-free**: it
carries meaning (types, capacities, relationships), never icons, colors, or
layout styling. Any renderer or provider mapping sits on top of it.

- **Implementation:** [`@artimus/aal-spec`](../../packages/aal-spec) — TypeScript types, Zod schema, catalogue, validation, parser/serializer.
- **Machine schema:** [`AAL_JSON_SCHEMA.json`](./AAL_JSON_SCHEMA.json) (JSON Schema draft 2020-12, generated from the Zod schema — do not hand-edit; run `npm run emit:schema -w packages/aal-spec`).
- **Related:** [Component catalogue](./COMPONENT_CATALOGUE.md) · [Validation rules](./VALIDATION_RULES.md)

---

## Serialization & versioning

- Canonical serialization is **JSON** (YAML deferred until JSON stabilizes).
- Every document carries `aalVersion` (current: **`"1.5"`**; supported: `1.0`, `1.1`, `1.2`, `1.3`, `1.4`, `1.5`).
- **Unknown-field policy:** unknown keys inside `config` and `metadata` are
  **preserved**, not rejected — documents are forward-compatible.
- **Unsupported version policy:** a document with an unknown `aalVersion` parses
  structurally but fails semantic validation (`AAL_UNSUPPORTED_VERSION`).
  Migrations (older → current) will be added as pure functions in
  `packages/aal-spec/src/version.ts` as new versions land, so old documents are
  upgraded on load rather than rejected.
- **Minor versions are additive.** New optional fields bump the minor version with
  no migration; every older 1.x document stays valid. Breaking changes require 2.0
  plus a written migration.

### Changelog

| Version | Date | Changes |
|---|---|---|
| 1.0 | 2026-12-06 | Initial AAL. |
| 1.1 | 2026-12-25 | Optional component `config.replicas` (int ≥ 1; availability only — `capacityRps` stays the total), `config.availability` (0–1 per replica; default from the catalogue type), `config.queueCapacity` (int ≥ 0; stochastic mode drops beyond it). Optional fault `startSeconds` (≥ 0) and `durationSeconds` (> 0) for temporal faults/recovery in stochastic mode. |
| 1.2 | 2026-12-29 | Optional connection `config.retryBackoffMs` (≥ 0), `config.optional` (boolean), `config.circuitBreaker` (`failureThreshold` 0–1, `windowSeconds`, `minimumCalls`, `openSeconds`; `{}` = on with defaults). Optional component `config.monthlyCostUsd` (≥ 0). `retries` and `timeoutMs` now affect both simulation modes. |
| 1.3 | 2026-12-30 | Optional document `requestTypes` (`id`, `name`, `share` ≥ 0, `connectionIds`). Optional workload `traffic` (`shape`: `steady`, `spike`, or `day`; `peakMultiplier` 1–100). Optional component `config.autoscaling` (`minReplicas` and `maxReplicas` ≥ 1, `targetUtilization` 0–1, `startupSeconds` ≥ 0; `{}` = on with defaults). |
| 1.4 | 2026-12-30 | Optional group `kind` (`region` or `zone`), `parentId` (the region of a zone), `position`, and `size` (`width`, `height` > 0). Optional document `network` (`betweenZonesMs`, `betweenRegionsMs`, both ≥ 0). New fault kinds `zone_outage` and `region_outage`, whose `targetId` is a group. |
| 1.5 | 2026-12-30 | Optional component `product` (such as `kafka`) and `config.standby` (`regionId`, `switchSeconds` ≥ 0, `lagSeconds` ≥ 0). Optional `cloud` (`aws`, `gcp`, or `azure`) on the document and on a region. |

- **Round-trip guarantee:** `parse(serialize(doc))` yields a document deep-equal
  to `doc`. Export → import never loses information (covered by tests).

## Top-level structure

```jsonc
{
  "aalVersion": "1.0",
  "system":      { /* AalSystem */ },
  "components":  [ /* AalComponent[] */ ],
  "connections": [ /* AalConnection[] */ ],
  "groups":      [ /* AalGroup[]  (optional) */ ],
  "scenarios":   [ /* AalScenario[] (optional) */ ],
  "requestTypes": [ /* AalRequestType[] (optional) */ ],
  "network":     { /* AalNetwork (optional) */ },
  "cloud":       "aws", // or "gcp", "azure" (optional)
  "metadata":    { /* open; `flows` (API paths) and `codeMap` (classes, methods, calls) are written by ingest, see docs/ingest/INGEST.md */ }
}
```

A component's `metadata.decision` holds the author's decision note: `reason`, `alternatives`, and
`tradeoffs`, all optional text.

`components`, `connections`, `groups`, `scenarios`, and `metadata` all default to
empty when omitted, so the minimal valid document is just `aalVersion` + `system`.

## Entities

### `system`
| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | string | ✓ | stable id |
| `name` | string | ✓ | |
| `description` | string | | |

### `component` (`AalComponent`)
| Field | Type | Required | Default | Notes |
|---|---|---|---|---|
| `id` | string | ✓ | | unique within the document |
| `type` | string | ✓ | | vendor-neutral type id (see catalogue); unknown types **degrade** (warning) |
| `product` | string | | none | the real product, such as `kafka`; ids are in [`products.ts`](../../packages/aal-spec/src/products.ts), unknown ones are shown as written. It only changes the name, logo, and advice |
| `name` | string | ✓ | | display name |
| `position` | `{x,y}` | | `{0,0}` | canvas coordinates (kept in AAL per spec) |
| `config` | object | | `{}` | see below; open (`additionalProperties`) |
| `metadata` | object | | `{}` | open |

**`config`** (all optional, open to extra keys):
`capacityRps` (max requests/sec before saturation), `processingLatencyMs` (fixed
per-request processing time).

### `connection` (`AalConnection`)
A **directed** relationship between two components.

| Field | Type | Required | Default | Notes |
|---|---|---|---|---|
| `id` | string | ✓ | | unique within the document |
| `from` | string | ✓ | | source component id |
| `to` | string | ✓ | | target component id |
| `type` | enum | | `synchronous` | `synchronous` \| `asynchronous` \| `replication` |
| `protocol` | string | | | open string; well-known: HTTP, HTTPS, gRPC, JDBC, SQL, event, queue, stream, replication, tcp |
| `config` | object | | `{}` | see below; open |
| `metadata` | object | | `{}` | open |

**`config`** (all optional, open): `latencyMs`, `capacityRps`,
`requestRatePerSec`, `payloadSizeBytes`, `timeoutMs`, `retries`.

### `group` (`AalGroup`, optional)
Without `kind`, a logical grouping of components (e.g. a bounded context) that is neither drawn nor
simulated. With `kind`, a region or zone: a box on the canvas, in which copies of its components run.

| Field | Type | Required | Default |
|---|---|---|---|
| `id` | string | ✓ | |
| `name` | string | ✓ | |
| `componentIds` | string[] | | `[]` |
| `kind` | `region` \| `zone` | | none |
| `parentId` | string: the region a zone is in | | none |
| `cloud` | `aws` \| `gcp` \| `azure`, for a region | | the document's |
| `position`, `size` | `{ x, y }`, `{ width, height }` | | |
| `metadata` | object | | `{}` |

A component may be in several zones; its `replicas` are spread evenly over them. It is listed in the zone
only, not also in the region around it. Listed directly in a region, it is lost with the region but not
with a zone.

### `network` (`AalNetwork`, optional)
Extra time of a call, there and back: `betweenZonesMs` (default 1) inside a region and `betweenRegionsMs`
(default 60).

### `requestType` (`AalRequestType`, optional)
One kind of request and its own path. Without any, every request uses every connection.

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | string | ✓ | unique within the document |
| `name` | string | ✓ | such as "Place order" |
| `share` | number ≥ 0 | ✓ | a weight among all types |
| `connectionIds` | string[] | | the connections it uses; removing a connection removes it here |

### `scenario` (`AalScenario`, optional)
A simulation run configuration, kept **separate** from the architecture topology.

| Field | Type | Required | Default | Notes |
|---|---|---|---|---|
| `id` | string | ✓ | | |
| `name` | string | ✓ | | |
| `workload` | `{entryComponentId, arrivalRatePerSec, traffic?}` | | | entry component must exist; `traffic` is `{shape, peakMultiplier?}` |
| `durationSeconds` | number > 0 | | | |
| `seed` | integer | | | fixed seed → reproducible runs |
| `faults` | array | | `[]` | shape intentionally open in v1; concrete fault catalogue is in the simulation engine |
| `overrides` | object | | `{}` | per-run config overrides |
| `metadata` | object | | `{}` | |

## Example

See [`packages/aal-spec/fixtures/valid/ecommerce.json`](../../packages/aal-spec/fixtures/valid/ecommerce.json)
for a complete, valid document (the e-commerce reference system).

## Parsing contract

`parseAalDocument(input: unknown)` returns a discriminated union:

```ts
| { ok: true;  document: AalDocument; warnings: ValidationIssue[] }
| { ok: false; document: null;        errors: ValidationIssue[]; warnings: ValidationIssue[] }
```

Structural validation (Zod) runs first; if it passes, semantic validation runs.
Any `error`-severity issue makes the result `ok: false`. Warnings never block.
See [Validation rules](./VALIDATION_RULES.md) for every code.
