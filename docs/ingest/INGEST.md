# Ingest: infrastructure manifests → AAL

`artimus ingest` reads the infrastructure files in a repository and writes an
AAL document you can open in the editor, validate, and simulate.

```bash
npm run ingest -- path/to/repo -o repo.aal.json          # write a file
npm run ingest -- path/to/repo --name "Checkout" > x.json # or stdout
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
| Terraform | M10 slice 4 | | |

`*.override.*` compose files are skipped (their base file is ingested).

**Kubernetes specifics**

- **Replicas.** `HorizontalPodAutoscaler.minReplicas` takes precedence over `spec.replicas`.
- **Public entry points.** `LoadBalancer` / `NodePort` Services and Ingress backends count as public.
- **Workload typing.** CronJobs default to `scheduler` and Jobs to `worker` when no image rule matches.
- **Load generators.** A load generator (`loadgenerator`, `locust`, `k6`, …) becomes the `client` entry point instead of a synthetic Users client.
- **Unresolved hosts.** Env hosts that point at no Service are reported as notes.
- **Helm and Kustomize** sources are reported and skipped; render them first (`helm template …`, `kustomize build …`) and ingest the output.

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
`compose:deploy/compose.yaml#db`. Re-ingesting merges on that key (M10 slice 5).

## Fixtures

Fixtures live in `packages/ingest/fixtures/`, with sources and licenses in its
README. Each fixture is checked to:

- map to the expected components and connections;
- round-trip through the import boundary;
- validate with no errors;
- simulate unsaturated;
- carry provenance;
- leak no environment values.
