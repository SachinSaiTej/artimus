# Ingest: source code and infrastructure → AAL

`artimus ingest` reads the **Python and Java source** and the infrastructure
files in a repository and writes an AAL document you can open in the editor,
validate, and simulate. No AI is involved.

```bash
npm run ingest -- path/to/repo -o repo.aal.json          # write a file
npm run -s ingest -- path/to/repo --name "Checkout" > x.json # stdout needs -s (npm's banner)
```

Then **Import JSON** on the dashboard.

## Safety

- **Read-only.** It reads text files; it never builds, installs, or runs anything
  from the repository.
- **Defensive walk.** Symlinks are not followed; `.git`, `node_modules`,
  `vendor`, `dist`, `build`, `target`, `.terraform`, and virtualenvs are skipped.
  Files are capped at 1 MB and 5,000 per run.
- **No secret copying.** Environment values are inspected only for hostnames;
  credentials, paths, and the values themselves are never written to the output.
- **Same rules as a human edit.** Everything is applied through `applyCommand`
  as one batch, then checked. An error-level validation issue aborts the run.

## What is detected

| Source | Status | Components | Connections |
|---|---|---|---|
| docker-compose (`compose.yaml`, `docker-compose*.yml`) | ✅ | one per service | `depends_on`, env values naming another service |
| Kubernetes manifests (plain YAML, multi-document, `List`) | ✅ | Deployment / StatefulSet / DaemonSet / ReplicaSet / Job / CronJob / Pod; an Ingress becomes a load balancer | container env values naming a Service (`svc`, `svc.ns`, `svc.ns.svc.cluster.local`), resolved to workloads by label selector; Ingress → backends |
| Terraform (`*.tf`, AWS + common GCP/Azure) | ✅ | mapped resources (`packages/ingest/src/terraform-rules.ts`); IAM, security groups, VPCs, subnets, DNS records and other infra-only resources are skipped and counted | runtime references between mapped resources (configuration attributes such as `role`, `subnet_ids`, `s3_bucket` ignored); glue resources — listeners, target-group attachments, API integrations, event-source mappings, SNS subscriptions — resolved through aliases |

`*.override.*` compose files are skipped (their base file is ingested).

**Kubernetes specifics**

- **Replicas.** `HorizontalPodAutoscaler.minReplicas` takes precedence over `spec.replicas`.
- **Public entry points.** `LoadBalancer` / `NodePort` Services and Ingress backends count as public.
- **Workload typing.** CronJobs default to `scheduler` and Jobs to `worker` when no image rule matches.
- **Load generators.** A load generator (`loadgenerator`, `locust`, `k6`, …) becomes the `client` entry point instead of a synthetic Users client.
- **Unresolved hosts.** Env hosts that point at no Service are reported as notes.
- **Helm and Kustomize** sources are reported and skipped; render them first (`helm template …`, `kustomize build …`) and ingest the output.

**Terraform specifics**

- **Parser.** A small HCL scanner (`src/hcl.ts`) reads blocks, nested attribute paths, literals and references. It never evaluates expressions, variables or functions.
- **Modules** are not expanded; each one is reported with its source.
- **Replicas** come from literal `desired_capacity` / `min_size`, `desired_count`, `num_cache_clusters`, `target_size`, `instances`, or `count`.
- **Public load balancers.** `internal = true` makes a load balancer non-public.
- **Duplicate names.** When names repeat across types (`aws_lb.web`, `aws_autoscaling_group.web`), each gets its short type as a suffix (`web-lb`, `web-autoscaling-group`).

### Typing components

`packages/ingest/src/rules.ts` is a rule table; first match wins.

1. **Image rules.** Run against the image name, with the registry and tag stripped.
   For example `postgres`, `mariadb`, `redis`, `rabbitmq`, `kafka`, `nginx` and
   `elasticsearch` each map to a catalogue type. Confidence 0.9.
2. **Name rules** (built from source, no image). For example `proxy` → load
   balancer, `*-worker` → worker, `db` → relational database. Confidence 0.6.
3. **Otherwise** a generic `service`. Confidence 0.5 with an image, 0.4 without.

To add a mapping, add one line to the table. A unit test checks that every rule
targets a catalogue type.

### Connections from environment variables

A value creates a connection when it names another service (by service name,
`container_name`, `hostname`, or network alias) as:

- a URL (`postgres://user:pw@db:5432/app` → `db`, protocol `postgres`);
- `host:port` (`cache:6379`);
- a **bare word** — only when the variable name says it holds a host (`*_HOST`,
  `*_ADDR`, `*_SERVER`, `*_URL`, `*_ENDPOINT`, `*_BROKERS`, …). This avoids
  false links such as `MYSQL_DATABASE=wordpress`.

Calls to a queue or stream are asynchronous; everything else is synchronous.

### Making it simulate

- **Users client.** A synthetic `Users` client is added. It feeds services that
  publish ports; if none do, it feeds the router/compute components that nothing
  else calls.
- **Baseline scenario.** An `Ingested baseline` scenario sends 100 rps from Users.
  Both the client and the scenario are marked `metadata.ingest.synthetic` /
  `assumed`.
- **Defaults.** Capacity and latency are catalogue defaults, listed in
  `metadata.ingest.assumedConfig`. Replace them with real numbers.
- **Layout.** The result is laid out with ELK (`@artimus/layout`).

## Provenance

Every ingested component and connection carries `metadata.source`:

```json
{ "file": "deploy/compose.yaml", "line": 20, "detector": "compose",
  "confidence": 0.9, "evidence": "image \"mariadb:11.8\" matched rule mysql" }
```

Each component also gets a stable key in `metadata.ingest.key`, for example
`compose:deploy/compose.yaml#db`, `k8s:deploy/app.yaml#shop/Deployment/api`, or
`tf:infra/main.tf#aws_lb.web`.

In the editor, selecting an ingested component or connection shows an
**Ingested from** card in the Inspector. It lists the file and line, the
detector, the confidence, the evidence, any assumed defaults, and stale or
type-conflict notices. Stale components carry a **STALE** tag on the canvas.

## Re-ingest (merge)

```bash
npm run ingest -- path/to/repo --merge shop.aal.json -o shop.aal.json
```

`--merge` takes a previous ingest (hand-edited or not) and updates it in place.
Components are matched by provenance key and connections by their endpoints'
keys, never by id.

| Situation | What happens |
|---|---|
| You renamed, moved, retyped, or retuned a component; added components, connections, scenarios, groups | **Kept as you left it** |
| Still detected | `metadata.source` refreshed (file / line / evidence may move) |
| Detected type differs from your type | Your type kept; `metadata.ingest.detectedType` + an Inspector note + a CLI line |
| Newly detected | Added, placed to the right of the existing diagram (ELK order) |
| No longer detected | `metadata.ingest.stale = true`, `INGEST_STALE` warning, STALE tag. **Never deleted** |
| Stale and detected again | Stale flag cleared |
| Same source ingested twice | No changes (idempotent) |

The whole merge is one validated `applyCommand` batch. The CLI then prints a
summary (new / refreshed / revived / stale / type conflicts), computed with
`diffDocuments`.

## Fixtures

Fixtures live in `packages/ingest/fixtures/`, with sources and licenses in its
README. Each fixture is checked to:

- map to the expected components and connections;
- round-trip through the import boundary;
- validate with no errors;
- simulate unsaturated;
- carry provenance;
- leak no environment values.

## Source code (Python and Java)

The code is parsed (tree-sitter), never run. Each result keeps the file and line
it came from.

| Found | How |
|---|---|
| **Services** | folders with a build file or Dockerfile that serve requests or start a program; several runnable Flask/FastAPI apps in one folder become one service each. Tied to the compose / Kubernetes service that deploys them |
| **APIs** | FastAPI, Flask, Django / DRF, Spring MVC and WebFlux, JAX-RS, Micronaut; gRPC services. Router prefixes and context paths are included |
| **Databases, caches, search, files** | the client library in use; configuration, then the installed driver, decides which product |
| **Queues and streams** | producers and listeners (Kafka, RabbitMQ, SQS, JMS, Celery, …) joined by topic; Celery tasks run in a separate worker |
| **Calls to other services** | HTTP clients, Feign, gRPC stubs. The address comes from constants, setting names, Spring configuration, or a localhost port |
| **Outside systems** | public hosts and known vendor clients (Stripe, OpenAI, mail, …), marked `metadata.outside` |
| **Gateways** | Spring Cloud Gateway and Zuul routes, so APIs show their public path |

Library rules live in `packages/ingest/src/code/libraries.ts`; adding one is one line.

### API paths

Each API, message listener, and scheduled job is followed through the services in
the repository and stored in `metadata.flows` (`readFlows` in `@artimus/aal-spec`
reads and checks it): `entry`, ordered `steps` (`from`, `to`, `label`, `file`,
`line`, `async`, `in`, `query`), and `gaps`. Connections list the calls behind them in
`metadata.calls`.

### One repository per service

Ingest each repository on its own. Kafka and the services it calls appear as outside parts. A
consumer of several topics gets one entry per topic; when one function handles them all, each entry
lists the steps of all of them and says so. Import the files into one
project and choose **Open project** to see the services together: topics are matched by exact name,
API calls by service name and path.

### Queries

A step that uses a database also says what it runs (`step.query`) and the function it is written in (`step.in`).

- **SQL** (`kind: sql`): written in the call, kept in a variable or constant, or declared with `@Query` in Java.
- **Code** (`kind: code`): for ORMs and other clients, the call as written, such as `Order.objects.filter(status="…")`.
- Text and numbers inside a query are replaced by `?` or `…`, and SQL comments are removed: they can hold secrets or
  personal data. Intervals and `limit` stay. Table and column names stay.
- SQL put together at run time shows only what is written in the code. Both sides of an `if` are listed.
- Not read: `.sql` files, MyBatis XML, stored procedures, and the SQL an ORM generates.

The first sentence of a job's or API's own documentation is kept as `flow.description`.

### Scheduled jobs and background loops

Work that starts on a clock is shown as a **timers** component (type `scheduler`) connected to the
service that runs it, or to the queue for Celery beat. Each job keeps its timing (`metadata.schedules`,
`flow.timing`) and has a path like an API. Read from:

| Where | What |
|---|---|
| Python | APScheduler (`scheduled_job`, `add_job`), Celery beat (`beat_schedule`, `add_periodic_task`), `schedule`, `fastapi_utils` `repeat_every`, django-crontab, huey-style `periodic_task` |
| Java | Spring `@Scheduled` (rate, delay, cron, `timeUnit`, settings), Quarkus `every`, `ScheduledExecutorService`, `java.util.Timer`, Quartz |
| Both | Endless loops that do work and then pause for a second or more |
| Manifests | Kubernetes `CronJob`, AWS EventBridge rules and schedules, Google Cloud Scheduler |

- Timing can come from constants, simple arithmetic, configuration files, or a setting's default (marked as a default).
- A cron expression that is unusual, or whose weekday numbers mean different days in different tools, is shown as written.
- Not jobs, so left out: retry loops, streaming answers, loops with pauses under a second, keep-alive loops, one-off dates.
- Not covered: Airflow DAGs, schedules created from data at run time, and one-off background tasks (they belong to the API that starts them).
- Job traffic is tiny next to user traffic, so timers do not add load in the simulation.

### Code map

`ingest` also saves the classes, methods, and calls of each service in `metadata.codeMap`. The app
uses it to zoom into a service and to show calls in order.

```
metadata.codeMap
  version    1
  services[]   components  the diagram components this code runs as
    units[]    name, kind (class, interface, enum, record, file), role, file, line, bases
      methods[]  name, params, returns, line, entry (APIs, topics, jobs it handles)
        calls[]    line, and one of: to (methods), reach (another component), gap (not followed)
```

The exact fields are in `packages/aal-spec/src/code-map.ts`. A part that is malformed is ignored when
the file is opened; the rest still works.

- **Saved:** names, parameter names and types, return types, file and line, and which method calls which.
- **Not saved:** source code, comments, and the values passed to a call.
- **Roles** (entry point, business logic, data access, outside call) come from annotations and from
  what a class does. If neither is clear, it is "Other".
- **Several implementations** of an interface are all kept as possible targets.
- **Test code** is left out.

Exported files contain the code map. Share links never do. Designs made before this existed have
none: run `ingest` again and import the file with **Update it**.

### Limits

- **Only Python and Java.** Other languages are counted and reported; calls made
  by those files are missing.
- **A path lists every step that *can* happen.** Conditions are not evaluated, so
  both sides of an `if` appear.
- **Addresses decided at run time** cannot be known. They are listed as gaps, not guessed.
- **Database per service.** When code uses a database that no manifest describes,
  each service is assumed to have its own.
- **Unknown packages.** A package with no rule is not drawn. The command lists
  these: `missing` when a matching credential (`ACME_API_KEY` next to `import acme`)
  shows it is an outside service, `unknown` otherwise. A rule is one line in
  `src/code/libraries.ts`.
- **`unused?`** in the output, on a component in the editor, and as
  `metadata.unreached` on a connection, means the call is in the code but no API, message, job, or start-up code
  was found that gets there. Calls made through dynamic dispatch can be marked by mistake.
- Web addresses inside text, such as a `User-Agent`, are not treated as calls.
- Tests, docs, examples, migrations, and generated stubs are left out.
- Setting *names* are kept, values are not; URLs lose credentials and queries.

### The same system described twice

Compose files, Kubernetes overlays, and release bundles often repeat one system.
A set of components that mostly repeats another is folded into it; compose files
for tests are skipped. Otherwise equal names stay separate (two services may each
have a `db`).

### Accuracy on real repositories

Measured 2026-12-29 against lists written by reading the source, at pinned commits:

| Repository | APIs | Connections in code | Paths checked |
|---|---|---|---|
| fastapi/full-stack-fastapi-template | 23 of 23, 0 extra | 2 of 2, 0 extra | 3 of 3 |
| spring-petclinic/spring-petclinic-microservices | 16 of 16, 0 extra | 10 of 10, 0 extra | 3 of 3 |

Two well-structured projects do not prove every codebase works. The rules were
also adjusted while looking at these and six other public repositories, so expect
new repositories to do somewhat worse. To repeat the check:
`npm run accept -w @artimus/ingest -- <folder with both clones>` (it prints the
clone commands).

One known gap in PetClinic: the chat API lets the AI model call back into other
services at run time. Those connections are shown, but not as part of that API's path.
