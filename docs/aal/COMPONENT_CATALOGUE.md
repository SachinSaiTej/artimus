# AAL Component & Connection Catalogue (v1)

The **semantic**, vendor-neutral registry. Source of truth:
[`packages/aal-spec/src/catalogue.ts`](../../packages/aal-spec/src/catalogue.ts).
It carries meaning only — **no presentation** (icons/colors/sizes live in the
`apps/web` UI registry, mapped by `type`).

Each type declares a `simulationBehavior` — the abstract role the simulation
engine keys its handlers off — and a `defaultConfig` applied when a
component of that type is created.

## Component types (19)

| Type | Category | Label | Sim. behavior | Default capacityRps | Default latencyMs | Assumed availability |
|---|---|---|---|---|---|---|
| `client` | networking | Client | source | — | — | 0.9999 |
| `dns` | networking | DNS | router | 100000 | 1 | 0.9999 |
| `load_balancer` | networking | Load Balancer | router | 20000 | 1 | 0.9995 |
| `api_gateway` | networking | API Gateway | router | 10000 | 2 | 0.9995 |
| `cdn` | networking | CDN | router | 50000 | 1 | 0.9999 |
| `firewall` | networking | Firewall | router | 30000 | 1 | 0.9995 |
| `service` | application | Service | compute | 2000 | 20 | 0.999 |
| `worker` | application | Worker | compute | 500 | 50 | 0.999 |
| `scheduler` | application | Scheduler | compute | 100 | 10 | 0.999 |
| `serverless_function` | application | Serverless Function | compute | 1000 | 30 | 0.999 |
| `relational_database` | data | Relational Database | datastore | 1000 | 10 | 0.999 |
| `nosql_database` | data | NoSQL Database | datastore | 5000 | 5 | 0.999 |
| `cache` | data | Cache | datastore | 50000 | 1 | 0.999 |
| `object_storage` | data | Object Storage | datastore | 5000 | 15 | 0.9999 |
| `search_index` | data | Search Index | datastore | 3000 | 8 | 0.999 |
| `message_queue` | messaging | Message Queue | queue | 10000 | 2 | 0.9995 |
| `event_stream` | messaging | Event Stream | stream | 20000 | 2 | 0.9995 |
| `replica_group` | resilience | Replica Group | group | — | — | 0.9999 |
| `availability_zone` | resilience | Availability Zone | group | — | — | 0.9999 |

> Default values are **educational starting points**, not measured figures. Users
> override them per component. `client` and the `group` types have no processing
> config (a source originates traffic; groups are boundaries, not nodes).
> `availability_zone` is no longer in the palette: draw a **Zone** box instead, which can be
> simulated. Designs that use the component still open.

### Simulation behaviors
| Behavior | Meaning |
|---|---|
| `source` | originates traffic into the system | 0.999 |
| `router` | forwards with little/no processing | 0.999 |
| `compute` | processes with capacity + latency | 0.999 |
| `datastore` | stateful store with capacity + latency | 0.999 |
| `queue` | buffers work | 0.999 |
| `stream` | pub/sub fan-out | 0.999 |
| `group` | logical boundary, not a processing node | 0.999 |

**Unknown types:** any `type` not listed here is accepted and preserved, but
flagged `UNKNOWN_COMPONENT_TYPE` (warning) and rendered with a neutral fallback.

## Connection types

| Type | Meaning |
|---|---|
| `synchronous` | caller waits for a response (default) | 0.999 |
| `asynchronous` | fire-and-forget / deferred | 0.999 |
| `replication` | data replication between stores | 0.999 |

**Well-known protocols** (open set — any string is allowed on `connection.protocol`):
`HTTP`, `HTTPS`, `gRPC`, `JDBC`, `SQL`, `event`, `queue`, `stream`, `replication`, `tcp`.

## Extending the catalogue

Add an entry to `COMPONENT_CATALOGUE` in `catalogue.ts` (type id, category, label,
`simulationBehavior`, `defaultConfig`). That single change makes the type known to
validation and the editor palette — no schema change required (AAL `type` is an
open string). Keep new types vendor-neutral; provider specifics belong in
`component.metadata`.

**Assumed availability** (AAL 1.1) is an educational per-replica default used when
`config.availability` is unset — not a vendor SLA. Unknown types assume 0.999.
