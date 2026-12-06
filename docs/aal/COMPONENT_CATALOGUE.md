# AAL Component & Connection Catalogue (v1)

The **semantic**, vendor-neutral registry. Source of truth:
[`packages/aal-spec/src/catalogue.ts`](../../packages/aal-spec/src/catalogue.ts).
It carries meaning only — **no presentation** (icons/colors/sizes live in the
`apps/web` UI registry, mapped by `type`).

Each type declares a `simulationBehavior` — the abstract role the simulation
engine (M4) keys its handlers off — and a `defaultConfig` applied when a
component of that type is created.

## Component types (19)

| Type | Category | Label | Sim. behavior | Default capacityRps | Default latencyMs |
|---|---|---|---|---|---|
| `client` | networking | Client | source | — | — |
| `dns` | networking | DNS | router | 100000 | 1 |
| `load_balancer` | networking | Load Balancer | router | 20000 | 1 |
| `api_gateway` | networking | API Gateway | router | 10000 | 2 |
| `cdn` | networking | CDN | router | 50000 | 1 |
| `firewall` | networking | Firewall | router | 30000 | 1 |
| `service` | application | Service | compute | 2000 | 20 |
| `worker` | application | Worker | compute | 500 | 50 |
| `scheduler` | application | Scheduler | compute | 100 | 10 |
| `serverless_function` | application | Serverless Function | compute | 1000 | 30 |
| `relational_database` | data | Relational Database | datastore | 1000 | 10 |
| `nosql_database` | data | NoSQL Database | datastore | 5000 | 5 |
| `cache` | data | Cache | datastore | 50000 | 1 |
| `object_storage` | data | Object Storage | datastore | 5000 | 15 |
| `search_index` | data | Search Index | datastore | 3000 | 8 |
| `message_queue` | messaging | Message Queue | queue | 10000 | 2 |
| `event_stream` | messaging | Event Stream | stream | 20000 | 2 |
| `replica_group` | resilience | Replica Group | group | — | — |
| `availability_zone` | resilience | Availability Zone | group | — | — |

> Default values are **educational starting points**, not measured figures. Users
> override them per component. `client` and the `group` types have no processing
> config (a source originates traffic; groups are boundaries, not nodes).

### Simulation behaviors
| Behavior | Meaning |
|---|---|
| `source` | originates traffic into the system |
| `router` | forwards with little/no processing |
| `compute` | processes with capacity + latency |
| `datastore` | stateful store with capacity + latency |
| `queue` | buffers work |
| `stream` | pub/sub fan-out |
| `group` | logical boundary, not a processing node |

**Unknown types:** any `type` not listed here is accepted and preserved, but
flagged `UNKNOWN_COMPONENT_TYPE` (warning) and rendered with a neutral fallback.

## Connection types

| Type | Meaning |
|---|---|
| `synchronous` | caller waits for a response (default) |
| `asynchronous` | fire-and-forget / deferred |
| `replication` | data replication between stores |

**Well-known protocols** (open set — any string is allowed on `connection.protocol`):
`HTTP`, `HTTPS`, `gRPC`, `JDBC`, `SQL`, `event`, `queue`, `stream`, `replication`, `tcp`.

## Extending the catalogue

Add an entry to `COMPONENT_CATALOGUE` in `catalogue.ts` (type id, category, label,
`simulationBehavior`, `defaultConfig`). That single change makes the type known to
validation and the editor palette — no schema change required (AAL `type` is an
open string). Keep new types vendor-neutral; provider specifics belong in
`component.metadata`.
