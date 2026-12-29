# Source-code ingestion — which language first?

Status: **superseded 2026-12-29.** The owner decided on every language rather than
one first, and source-code ingestion **is** part of Phase 2 (checklist PART H,
round 7). Kept for the measured gaps in §1, which are the baseline to beat.

## 1. What manifests could not tell us (measured on the fixtures)

Run of `ingestDirectory` over every pinned fixture (2026-12-26):

| Fixture | Real components | Fell back to generic `service` | Connections | With a protocol | Only from `depends_on` |
|---|---|---|---|---|---|
| compose/nginx-flask-mysql | 3 | 1 (`backend`) | 3 | 0 | 2 |
| compose/react-express-mongodb | 3 | 2 (`backend`, `frontend`) | 3 | 0 | 2 |
| compose/wordpress-mysql | 2 | 1 (`wordpress`) | 2 | 0 | 0 |
| kubernetes/online-boutique | 12 | 10 (every first-party service) | 16 | 0 | 0 |
| terraform/aws-asg | 2 | 1 (the ASG's app) | 2 | 0 | 0 |
| **Total** | **22** | **15 (68%)** | **26** | **0** | **4** |

So manifests reliably give us *what infrastructure exists* (databases, caches,
queues, load balancers — matched by image or resource type) and *roughly who
can reach whom* (DNS names in env values, `depends_on`). They cannot give us:

1. **What a first-party service does.** Anything built from source (`build:`,
   a project image) is a generic `service` (low confidence for 14 of 15). That is 68% of
   components — and the interesting ones.
2. **Protocol** — 0 of 26 connections know HTTP vs gRPC vs SQL vs AMQP.
3. **Sync vs async.** Only inferred when the target is a known queue/stream;
   everything else defaults to synchronous.
4. **Fan-out (`callsPerRequest`)** and which endpoints call which — every edge
   is 1 call/request.
5. **Whether an edge is a call at all.** `depends_on` is start-up ordering; 4
   edges exist only because of it.
6. **Calls that leave no manifest trace** — external SaaS (Stripe, SES, S3 via
   SDK defaults), hostnames built in code, service discovery clients.
7. **Capacity / latency** — still catalogue defaults (not a source-code
   problem either; noted for completeness).

Items 1–6 are exactly what reading import statements and client construction
in source code recovers.

## 2. Languages actually behind the generic services

| Language | Generic services in the fixtures |
|---|---|
| Go | 4 (boutique: frontend, checkout, productcatalog, shipping) |
| Python | 3 (flask `backend`, boutique: email, recommendation) |
| JavaScript / TypeScript (Node) | 3 (express `backend`, boutique: currency, payment) + a React SPA |
| Java, C#, PHP | 1 each |

No language dominates; the top three are within one service of each other.

## 3. Approach, whatever the language

- **Parse, never execute.** Use `web-tree-sitter` (WASM, no native build, one
  grammar per language) so later languages reuse the same pipeline.
- **Rules as data**, like the image rule table: `import X` / `X.connect(url)` →
  `{ target type, protocol, sync|async }`. Example (Python): `psycopg`/`sqlalchemy`
  → database/SQL/sync, `redis` → cache, `celery`/`pika`/`aiokafka` → queue/async,
  `requests`/`httpx` → HTTP/sync with the URL host resolved through the same
  `hostsIn` logic, `grpc` → gRPC, `boto3.client('sqs'|'s3'|…)` → AWS types.
- **Attach to existing components, don't create new ones.** A source directory
  is matched to the manifest service whose `build.context` / Dockerfile points
  at it; source findings *upgrade* that component's type + confidence and
  annotate edges (protocol, sync/async, `depends_on`-only edges confirmed or
  flagged). Same provenance and merge rules as manifests.
- **Cheap, language-agnostic win first:** `.proto` files and OpenAPI specs give
  gRPC/HTTP protocol and service ↔ method maps for *every* language. Online
  Boutique's services all talk gRPC from protos — this alone would fill item 2
  for 16 of its edges.

## 4. Recommendation

1. **Slice 0 (any language): proto + OpenAPI detector.** Smallest effort, fixes
   protocol across languages.
2. **First language: Python** — FastAPI / Flask / Django, with the client rules
   above.
   - Ties for top usage in the fixtures, and is the most common language for
     the learner persona's projects and tutorials.
   - Your primary stack, so rule quality is easy to judge.
   - M12 adds a FastAPI backend to this repo: Artimus can ingest itself as a
     living fixture.
   - Its client libraries are explicit (one import ≈ one dependency type), so
     rules stay data, not heuristics.
3. **Second: Go** (most generic services in the fixtures; `net/http`, `grpc`,
   `database/sql` are uniform), then **TypeScript/Node** (can reuse the
   TypeScript compiler already in the toolchain).

**Alternatives if you weigh things differently:** Java/Spring (annotations make
endpoints and clients very explicit, but heavier grammar and fewer fixture
services), or TypeScript first (no new parser dependency, but Express code is
less uniform about clients).

**Decision needed:** pick the first language (recommended: Python, after the
proto/OpenAPI slice). The choice is recorded in PART H and becomes an M11/M12-era
slice; it is not part of Phase 2.
