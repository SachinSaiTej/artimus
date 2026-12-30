# Learn AAL

AAL, the Artimus Architecture Language, describes a system as a JSON file: its parts, how they
talk, and how much they can take. Artimus reads the file, draws it, and simulates it.

This guide builds one small system, a notes app, step by step. You only need to know what JSON
looks like. The finished file is [`examples/notes-app.aal.json`](examples/notes-app.aal.json).

**To try any complete file below:** save it as `something.aal.json`, then in Artimus open a
project and click **Import JSON**.

**Contents:** [The smallest file](#1-the-smallest-file) ·
[Components](#2-components-the-boxes) · [Connections](#3-connections-the-lines) ·
[Capacity and speed](#4-capacity-and-speed) · [Scenarios](#5-scenarios-traffic-to-test-with) ·
[The finished file](#6-the-finished-file) · [Handling failures](#7-handling-failures) ·
[Fixing errors](#8-fixing-errors) · [Exercises](#9-exercises) · [Cheat sheet](#10-cheat-sheet)

## 1. The smallest file

```json
{
  "aalVersion": "1.5",
  "system": { "id": "notes", "name": "Notes app" }
}
```

That is a valid design, with nothing in it yet. Everything else is a list you add to it.

## 2. Components: the boxes

```json
{
  "aalVersion": "1.5",
  "system": { "id": "notes", "name": "Notes app" },
  "components": [
    { "id": "users", "type": "client", "name": "Users", "position": { "x": 0, "y": 80 } },
    { "id": "api", "type": "service", "name": "Notes API", "position": { "x": 280, "y": 80 } },
    { "id": "db", "type": "relational_database", "name": "Notes DB", "position": { "x": 560, "y": 0 } }
  ]
}
```

- `id`: a short name for use inside the file. Each one must be different.
- `type`: what kind of part it is, from the list below.
- `name`: what people see.
- `position`: where it is drawn. You can leave it out and click **Auto-layout** in the editor.

| Category | Types |
|---|---|
| Networking | `client`, `dns`, `load_balancer`, `api_gateway`, `cdn`, `firewall` |
| Application | `service`, `worker`, `scheduler`, `serverless_function` |
| Data | `relational_database`, `nosql_database`, `cache`, `object_storage`, `search_index` |
| Messaging | `message_queue`, `event_stream` |
| Boundaries | `replica_group` |

Types never name a vendor: PostgreSQL is a `relational_database`, Kafka is an `event_stream`. To say which
product it is, add `"product": "postgresql"`. That changes the name on the diagram, not the simulation.

## 3. Connections: the lines

```json
{
  "aalVersion": "1.5",
  "system": { "id": "notes", "name": "Notes app" },
  "components": [
    { "id": "users", "type": "client", "name": "Users" },
    { "id": "api", "type": "service", "name": "Notes API" },
    { "id": "db", "type": "relational_database", "name": "Notes DB" }
  ],
  "connections": [
    { "id": "users-api", "from": "users", "to": "api", "type": "synchronous", "protocol": "HTTPS" },
    { "id": "api-db", "from": "api", "to": "db", "type": "synchronous", "protocol": "SQL" }
  ]
}
```

`from` and `to` are component ids. The direction is who calls whom, not where the data goes:
reading from a database is still `api` → `db`.

| `type` | Meaning | Example |
|---|---|---|
| `synchronous` | The caller waits for the answer, so this adds to the user's waiting time | API call, SQL query |
| `asynchronous` | The caller hands it over and moves on | Message to a queue |
| `replication` | A copy is kept somewhere else | Main database → replica |

`protocol` is only a label. Write whatever is clear.

## 4. Capacity and speed

A `config` tells the simulation what a part can take:

```jsonc
{ "id": "db", "type": "relational_database", "name": "Notes DB",
  "config": { "capacityRps": 500, "processingLatencyMs": 10 } }
```

- `capacityRps`: requests per second it can handle, all copies together.
- `processingLatencyMs`: how long one request takes when it is not busy.
- `replicas`: how many copies run. This improves availability; it does not raise `capacityRps`.

Without `capacityRps`, a part never becomes a bottleneck. Parts you drag in from the palette
start with typical values; in a file, you write them yourself.

A connection has a `config` too. The most useful field is `callsPerRequest`: with `3`, every
request to the API makes three database queries, so the database gets three times the load.

## 5. Scenarios: traffic to test with

```jsonc
"scenarios": [
  { "id": "busy", "name": "Busy day",
    "workload": { "entryComponentId": "users", "arrivalRatePerSec": 600 } }
]
```

A scenario saves a traffic level under a name, so you can run it again in **Simulate**.
`entryComponentId` is where the traffic starts, usually the client.

## 6. The finished file

Sending an email should not make the user wait, so the API puts it in a queue and a worker sends it.

```json
{
  "aalVersion": "1.5",
  "system": { "id": "notes", "name": "Notes app" },
  "components": [
    { "id": "users", "type": "client", "name": "Users", "position": { "x": 0, "y": 80 } },
    { "id": "api", "type": "service", "name": "Notes API", "position": { "x": 280, "y": 80 },
      "config": { "capacityRps": 800, "processingLatencyMs": 20, "replicas": 2 } },
    { "id": "db", "type": "relational_database", "name": "Notes DB", "position": { "x": 560, "y": 0 },
      "config": { "capacityRps": 500, "processingLatencyMs": 10 } },
    { "id": "queue", "type": "message_queue", "name": "Email queue", "position": { "x": 560, "y": 160 } },
    { "id": "mailer", "type": "worker", "name": "Mailer", "position": { "x": 840, "y": 160 } }
  ],
  "connections": [
    { "id": "users-api", "from": "users", "to": "api", "type": "synchronous", "protocol": "HTTPS" },
    { "id": "api-db", "from": "api", "to": "db", "type": "synchronous", "protocol": "SQL" },
    { "id": "api-queue", "from": "api", "to": "queue", "type": "asynchronous", "protocol": "queue" },
    { "id": "queue-mailer", "from": "queue", "to": "mailer", "type": "asynchronous" }
  ],
  "scenarios": [
    { "id": "normal", "name": "Normal day", "workload": { "entryComponentId": "users", "arrivalRatePerSec": 200 } },
    { "id": "busy", "name": "Busy day", "workload": { "entryComponentId": "users", "arrivalRatePerSec": 600 } }
  ]
}
```

Import it, open **Simulate**, and click ▷ next to a scenario:

| Traffic | What happens |
|---|---|
| **Normal day**, 200 per second | All fine. The database is 40% busy and a request takes about 43 ms. |
| **Busy day**, 600 per second | The database can only do 500. It is at 120%, and requests pile up. The API, at 75%, is fine. |

Artimus also marks the database **SPOF**, a single point of failure: every request needs it and
there is only one. The API is not marked, because it has two replicas.

## 7. Handling failures

These go in the `config` of a **connection**. All are optional.

```jsonc
{ "id": "api-reviews", "from": "api", "to": "reviews", "type": "synchronous",
  "config": {
    "timeoutMs": 300,       // give up waiting after 300 ms
    "retries": 2,           // then try two more times
    "retryBackoffMs": 100,  // wait 100 ms before the first retry, 200 ms before the second
    "circuitBreaker": {},   // stop calling for a while when most calls fail
    "optional": true        // if it still fails, answer without it
  } }
```

Retries are not free: when a part is overloaded, they add more load to it. Import
[`examples/retry-storm.aal.json`](examples/retry-storm.aal.json) to watch that happen.

**Regions and zones** are groups with a `kind`. List a component in several zones and its `replicas` are
spread over them, so losing one zone leaves the others running:

```jsonc
"groups": [
  { "id": "eu", "name": "Europe", "kind": "region" },
  { "id": "eu-a", "name": "Zone A", "kind": "zone", "parentId": "eu", "componentIds": ["api"] },
  { "id": "eu-b", "name": "Zone B", "kind": "zone", "parentId": "eu", "componentIds": ["api"] }
]
```

A scenario can take one away with `{ "kind": "zone_outage", "targetId": "eu-a" }`, or the whole region with
`region_outage`.

## 8. Fixing errors

A file with an **error** is not imported. A **warning** is shown, but the file still opens.

| Message code | What to do |
|---|---|
| `INVALID_JSON` | The JSON itself is broken: look for a missing comma or bracket. Comments are not allowed |
| `AAL_SCHEMA_INVALID` | A field is missing or has the wrong type. The message says where |
| `AAL_UNSUPPORTED_VERSION` | Use `"aalVersion": "1.5"` (1.0 to 1.4 also work) |
| `DUPLICATE_COMPONENT_ID`, `DUPLICATE_CONNECTION_ID` | Two entries share an `id`. Rename one |
| `DANGLING_CONNECTION_SOURCE`, `DANGLING_CONNECTION_TARGET` | `from` or `to` names a component that does not exist. Check for a typo |
| `SCENARIO_BAD_ENTRY` | `entryComponentId` names a component that does not exist |
| `UNKNOWN_COMPONENT_TYPE` (warning) | The type is not in the list above. It still works, with a plain icon |
| `ISOLATED_COMPONENT` (warning) | Nothing is connected to it |
| `DANGLING_GROUP_MEMBER` (warning) | A group lists a component that does not exist |
| `INGEST_STALE` (warning) | This part was made from code and is no longer found there. Delete it if it is gone |

## 9. Exercises

Start from the finished file each time.

1. **Survive the busy day.** Change one number so that 600 requests per second works.
2. **Add a cache.** Add a `cache` that the API calls first, with a capacity of 50000 and a latency of 1 ms.
   Assume four of five reads never reach the database: what should `callsPerRequest` be on `api-db`?
3. **Remove the single point of failure.** Make the database no longer marked SPOF.
4. **Break it on purpose.** Point a connection at a component that does not exist, import the file,
   and read the message.

<details>
<summary>Answers</summary>

1. Raise the database's `capacityRps` above 600, for example to 1000.
2. `"config": { "callsPerRequest": 0.2 }`. At 600 requests per second, the database then gets 120.
3. Add `"replicas": 2` to the database's `config`.
4. The file is refused with `DANGLING_CONNECTION_TARGET` (or `_SOURCE`), and nothing is added.

</details>

## 10. Cheat sheet

| Part | Must have | Often used |
|---|---|---|
| Document | `aalVersion`, `system.id`, `system.name` | `components`, `connections`, `scenarios`, `groups`, `requestTypes`, `network` |
| Component | `id`, `type`, `name` | `position`, `config`, `metadata` |
| Component `config` | | `capacityRps`, `processingLatencyMs`, `replicas`, `availability` (0 to 1), `queueCapacity`, `monthlyCostUsd`, `autoscaling` |
| Connection | `id`, `from`, `to` | `type` (default `synchronous`), `protocol`, `config`, `metadata` |
| Connection `config` | | `callsPerRequest`, `latencyMs`, `timeoutMs`, `retries`, `retryBackoffMs`, `circuitBreaker`, `optional` |
| Region or zone (in `groups`) | `id`, `name`, `kind` (`region` or `zone`) | `componentIds`, `parentId` (a zone's region), `position`, `size` |
| Scenario | `id`, `name` | `workload`, `durationSeconds`, `seed`, `faults` |

`metadata` is free space for your own notes, such as `{ "team": "checkout" }`. The editor shows a
component's `{ "decision": { "reason": "…", "alternatives": "…", "tradeoffs": "…" } }` as its decision note. Diagrams made from
code use it to remember which file and line each part came from, and the classes, methods, and calls
inside each service.

**A quick way to learn more:** draw something in the editor, use **Export** → **AAL JSON**, and read the file.

Next: [all fields](docs/aal/AAL_SPECIFICATION.md) ·
[component types and their typical values](docs/aal/COMPONENT_CATALOGUE.md) ·
[how the simulation calculates](docs/simulation/SIMULATION_MODEL.md) ·
[back to the README](README.md)
