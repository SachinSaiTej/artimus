# LEARNME — The Artimus Architecture Language (AAL)

A hands-on guide to writing, importing, and exporting AAL — the canonical JSON
format Artimus uses to describe a system. For the formal reference see
[`docs/aal/AAL_SPECIFICATION.md`](docs/aal/AAL_SPECIFICATION.md); this file is the
practical tutorial.

> **TL;DR** An architecture is one JSON document: a `system`, a list of
> `components`, and the `connections` between them. Everything else is optional.
> Import a ready-made example from
> [`examples/ecommerce-checkout.aal.json`](examples/ecommerce-checkout.aal.json).

---

## 1. Why AAL exists

AAL is **asset-free and vendor-neutral**: it stores *meaning* (a `service`, a
`cache`, a `synchronous` call), never pixels, icons, or AWS/GCP product names.
Icons and colors are added by the UI layer; cloud mappings can be layered on
later. The same document drives the editor today and the simulation engine later.

---

## 2. Document shape

```jsonc
{
  "aalVersion": "1.0",          // required — supported: "1.0"
  "system": {                    // required
    "id": "sys_shop",
    "name": "E-commerce Checkout",
    "description": "optional"
  },
  "components":  [ /* nodes */ ],   // optional (defaults to [])
  "connections": [ /* edges */ ],   // optional (defaults to [])
  "groups":      [ /* logical boundaries */ ],
  "scenarios":   [ /* traffic + faults for simulation (M4) */ ],
  "metadata":    { /* free-form */ }
}
```

**Minimum valid document** — just a version and a named system:

```json
{ "aalVersion": "1.0", "system": { "id": "sys_1", "name": "My System" } }
```

Omitted arrays/objects default to empty, so you only write what you need.

---

## 3. Components (the nodes)

```jsonc
{
  "id": "c_orders",                 // required, unique within the document
  "type": "service",                // required — see catalogue below
  "name": "Orders Service",         // required, human label
  "position": { "x": 880, "y": 160 }, // canvas coords (defaults to 0,0)
  "config": {                        // open map — unknown keys are preserved
    "capacityRps": 2000,             // max requests/sec before saturating
    "processingLatencyMs": 25        // fixed per-request processing time
  },
  "metadata": { "team": "checkout" } // free-form
}
```

### Component catalogue (the 19 built-in `type` ids)

| Category     | `type` ids |
|--------------|------------|
| networking   | `client`, `dns`, `load_balancer`, `api_gateway`, `cdn`, `firewall` |
| application  | `service`, `worker`, `scheduler`, `serverless_function` |
| data         | `relational_database`, `nosql_database`, `cache`, `object_storage`, `search_index` |
| messaging    | `message_queue`, `event_stream` |
| resilience   | `replica_group`, `availability_zone` |

Unknown types are **allowed** — they load and render with a generic icon and
raise an `UNKNOWN_COMPONENT_TYPE` *warning* (not an error), so the language stays
open for custom types.

---

## 4. Connections (the edges)

```jsonc
{
  "id": "e_orders_db",              // required, unique
  "from": "c_orders",               // required — a component id
  "to": "c_db",                     // required — a component id
  "type": "synchronous",            // synchronous | asynchronous | replication
  "protocol": "SQL",                // optional, open string (HTTP, gRPC, queue, …)
  "config": { "latencyMs": 10 },    // open map (latencyMs, timeoutMs, retries, …)
  "metadata": {}
}
```

- `synchronous` — caller waits (HTTP/gRPC/SQL request-response).
- `asynchronous` — fire-and-forget via a queue/stream (producer → queue → consumer).
- `replication` — data copied between stores (DB primary → replica).

`from`/`to` **must** reference existing component ids, or you get a
`DANGLING_CONNECTION_SOURCE`/`_TARGET` **error**.

---

## 5. Groups & scenarios (optional)

- **groups** — a named logical boundary (e.g. an availability zone) listing
  `componentIds`. Members must exist (else a `DANGLING_GROUP_MEMBER` warning).
- **scenarios** — traffic + faults for the simulation engine (M4). A scenario's
  `workload.entryComponentId` must be a real component (`SCENARIO_BAD_ENTRY`
  error otherwise). Safe to leave `scenarios: []` for now.

```jsonc
"scenarios": [{
  "id": "sc_peak", "name": "Black Friday peak",
  "workload": { "entryComponentId": "c_client", "arrivalRatePerSec": 8000 },
  "durationSeconds": 300, "seed": 42,
  "faults": [], "overrides": {}, "metadata": {}
}]
```

---

## 6. Validation — errors vs. warnings

Import **rejects errors** but **keeps warnings** (nothing is silently discarded).

| Severity  | Code | Meaning |
|-----------|------|---------|
| error     | `INVALID_JSON` | Not parseable JSON |
| error     | `AAL_SCHEMA_INVALID` | Wrong shape/types (e.g. missing `system.name`) |
| error     | `AAL_UNSUPPORTED_VERSION` | `aalVersion` not `"1.0"` |
| error     | `DUPLICATE_COMPONENT_ID` / `DUPLICATE_CONNECTION_ID` | Repeated id |
| error     | `DANGLING_CONNECTION_SOURCE` / `_TARGET` | Edge points at a missing component |
| error     | `SCENARIO_BAD_ENTRY` | Scenario entry component doesn't exist |
| warning   | `UNKNOWN_COMPONENT_TYPE` | `type` not in the catalogue |
| warning   | `ISOLATED_COMPONENT` | Component has no connections |
| warning   | `DANGLING_GROUP_MEMBER` | Group lists a missing component id |

---

## 7. Using AAL in the app

- **Import:** Dashboard → select a project → **Import JSON** → pick an
  `.aal.json` file. A valid doc opens as a new architecture; errors are shown
  and nothing is imported.
- **Export:** (editor, upcoming) serializes the current architecture back to
  canonical pretty JSON. Round-trips are loss-free: `parse(serialize(doc))` is
  deep-equal to `doc`.
- **Hand-editing:** write a `.aal.json` file following this guide and import it.
  Start from [`examples/ecommerce-checkout.aal.json`](examples/ecommerce-checkout.aal.json).

---

## 8. Try it now

1. Open the app → create (or pick) a project.
2. Click **Import JSON** and choose
   [`examples/ecommerce-checkout.aal.json`](examples/ecommerce-checkout.aal.json).
3. It opens in the editor with 9 components and 9 connections wired up.
4. To see validation in action, duplicate a component `id` in the file, or point
   a connection `to` a non-existent id, and re-import — you'll get a clear error.
