# ARTIMUS --- Product, Engineering & 90-Day Execution Checklist

> **Purpose:** This is the single source of truth and progress tracker
> for Artimus. Mark each item `[x]` only when it is genuinely complete,
> tested, and documented. Keep this file updated as implementation
> progresses.
>
> **Product strategy:** Build a useful non-AI Phase 1 while progressing
> through the AI Engineering cohort. Integrate AI after the core product
> and relevant learning foundations are ready.
>
> **Phase 1 rule:** Artimus must work without an LLM, AI API, agent,
> embeddings, or paid AI service.

------------------------------------------------------------------------

## Milestone status at a glance

> Visual tracker (added 2026-12-06). The numbered milestones **M0–M7** already
> live in **PART G — Implementation Roadmap** (§14–§21) with their full task
> lists; this table just mirrors their status so progress is visible at the top.
> The functional scope in §3 is delivered *across* these milestones, not 1:1.

| Milestone | Status | Summary | Branch |
|---|---|---|---|
| **M0** — Repository audit & decisions (§14) | ✅ Done | Audit, gap analysis, monorepo scaffold, git, editor-lib spike, decisions | `main` |
| **M1** — AAL v1 & domain model (§15) | ✅ Done | `@artimus/aal-spec`: types, Zod schema, catalogue, validation, parser, docs, 14 tests | `main` |
| **M2** — Backend & persistence (§16) | ✅ Done (local-first) | IndexedDB behind `ArtimusRepository` seam: projects, architectures, save/reload, versions, import/export — owner-verified persisting. FastAPI+Postgres cloud slice deferred behind the same seam. | merged to `main` |
| **M3** — Visual editor (§17) | ✅ Done | React Flow editor + dashboard shell: iconed palette, drag-to-add, move, connect, delete, properties inspector, live validation, undo/redo. 44 editor tests. | merged to `main` |
| **M4** — Simulation engine (§18) | ✅ Done | `@artimus/simulation-engine`: deterministic **analytical** model (flow propagation + M/M/1 queueing) → utilization, latency, throughput, bottlenecks, saturation. 22 tests + dev CLI. | merged to `main` |
| **M5** — Simulation dashboard (§19) | ✅ Done | In-editor Simulate mode: workload controls, canvas utilization overlay, metrics, load-sweep chart, drill-down, baseline compare. 57 web tests. | merged to `main` |
| **M6** — Failure & recovery (§20) | ✅ Done | Fault injection as AAL document transforms (component/connection outage, capacity degradation, latency increase), run on degraded doc, baseline-vs-healthy compare, canvas DOWN/impacted overlay. 7 engine + 8 web fault tests. | merged to `main` |
| **M7** — Hardening & public demo (§21) | ✅ Done | "Load sample" demo data, empty/error states, perf baseline doc, SECURITY.md, README rewrite, Vercel deploy config (`npm run build` verified). 67 web + 29 engine tests. | merged to `main` |
| **M8** — Foundations (§35) | ✅ Complete — owner verified 2026-12-29 | Legacy cleanup, CI, Playwright smoke, `applyCommand`, `diffDocuments`, explanation interface, code-split | `phase-2` |
| **M9** — Learner I (§36) | ✅ Complete — owner verified 2026-12-29 | Templates, PNG/SVG export, stochastic mode, availability + SPOF | — |
| **M10** — Phase 2: Codebase intelligence (§37) | ✅ Complete — owner verified 2026-12-29 | Python + Java source and compose / k8s / Terraform → components, connections, API paths; APIs view in the editor; re-ingest merge. No AI. Owner test list: `docs/TESTING_GUIDE.md`. |
| **M11** — Learner II (§38) | ✅ Complete — owner verified 2026-12-30 | Scheduled jobs, retries/timeouts/breakers, cost model, challenge mode, share links | `milestone-11` |
| **M13** — Phase 4: HLD→LLD zoom (§40) | ✅ Complete — owner verified 2026-12-30 | Zoom from a service into its classes, methods, and call sequences. Python + Java. No AI. | — |
| **M12** — Phase 3: AI (§39) | ⏸ Moved after M13 (owner, 2026-12-30) | FastAPI + Claude, client-run tools, BYOK, evals + tracing | — |

**Legend:** ✅ done · 🚧 in progress · ⬜ not started.
**Workflow:** each milestone is built on a `feat/mN-…` branch off `main`, then
merged back when done, so `main` stays a known-good restore point.

------------------------------------------------------------------------

## 0. How to use this checklist with Claude

-   [ ] Upload this Markdown file to Claude with access to the Artimus
    repository.
-   [ ] Ask Claude to read the entire document before proposing changes.
-   [ ] Ask Claude to inspect the existing repository before coding.
-   [ ] Ask Claude to produce a gap analysis and milestone plan.
-   [ ] Review and approve major architecture decisions before
    implementation.
-   [ ] Implement one milestone at a time.
-   [ ] Ask Claude to update this checklist whenever a task is
    completed.
-   [ ] Ask Claude not to mark anything complete unless it is
    implemented, tested, and documented.
-   [ ] Commit or otherwise back up this file whenever meaningful
    progress is made.

### First prompt to Claude

``` text
Read ARTIMUS_MASTER_CHECKLIST.md completely and treat it as the source of truth for product requirements and execution tracking.

Do not start coding yet.

First inspect the existing repository and report:
1. Current frontend, backend, database, tooling, and deployment setup.
2. Existing features and code that can be reused.
3. Gaps against this checklist.
4. Risks, inconsistencies, and missing decisions.
5. Recommended architecture and dependency order.
6. A milestone-based backlog with acceptance criteria.
7. Which decisions require my approval.

Do not replace existing technologies without a clear reason. Preserve working code. Do not implement AI features in Phase 1. Wait for my approval before structural changes.

After each approved implementation task, update this Markdown checklist. Only mark a checkbox complete when the implementation passes its acceptance criteria, tests, and documentation requirements.
```

------------------------------------------------------------------------

# PART A --- PRODUCT REQUIREMENTS DOCUMENT

## 1. Product vision

Artimus is a **System Design and Architecture Engineering Platform**. It
helps software engineers visually model software systems, represent them
in a structured architecture language, and simulate how those systems
behave under traffic, capacity constraints, and failures.

### Long-term product phases

-   [ ] **Phase 1 --- Visual Architecture Engineering:** Create and edit
    architectures, validate them, simulate traffic and failures, and
    inspect system behaviour.
-   [x] **Phase 2 --- Codebase Intelligence:** Ingest an existing
    codebase and map components, dependencies, and end-to-end flows.
-   [ ] **Phase 3 --- AI-assisted Architecture Engineering:** Generate,
    explain, modify, compare, and improve architectures using AI.
-   [ ] **Phase 4 --- Deep code view:** Zoom from the system design into a
    service, its classes and methods, and the sequence of calls behind an API.

**Current scope (2026-12-30):** Phases 1 and 2 are done. **Phase 4 (M13, §40) is
done; Phase 3 (AI, M12, §39) is next, on the owner's word.** The phase numbers are kept so older notes
still make sense.

### Product principles

-   [ ] Visual-first, structured underneath.
-   [ ] Deterministic core; AI is optional and comes later.
-   [ ] Explainable simulation results.
-   [ ] Extensible, vendor-neutral component model.
-   [ ] Portable, versioned architecture definitions.
-   [ ] Useful before any AI integration exists.
-   [ ] Clearly communicate that simplified simulations are
    approximations, not exact production predictions.

## 2. Target users and jobs to be done

**Primary users:** Software engineers, backend engineers, system-design
learners, and technical architects.

Users should be able to:

-   [ ] Create a system architecture from a blank canvas.
-   [ ] Add application, infrastructure, data, and messaging components.
-   [ ] Connect components and define communication relationships.
-   [ ] Configure component properties, capacities, and latency.
-   [ ] Save, reopen, version, import, and export architectures.
-   [ ] Define traffic and failure scenarios.
-   [ ] Run simulations and inspect throughput, latency, queues, errors,
    utilization, and bottlenecks.
-   [ ] Compare system behaviour under different scenarios.

### Initial example systems

-   [ ] E-commerce platform.
-   [ ] URL shortener.
-   [ ] Social media feed.
-   [ ] Ride-hailing backend.
-   [ ] Video streaming platform.
-   [ ] Order management system.

## 3. Phase 1 functional scope

### 3.1 Workspace and project management

-   [ ] Create a project.
-   [ ] Rename a project.
-   [ ] Duplicate a project.
-   [ ] Open a project.
-   [ ] Archive a project.
-   [ ] Create architecture documents inside a project.
-   [ ] Save architecture documents.
-   [ ] Reopen saved architecture documents without data loss.
-   [ ] Display clear save/sync status.
-   [x] Create named architecture snapshots. *(editor Snapshots drawer → Capture)*
-   [x] View basic version history. *(Snapshots list, newest first)*
-   [x] Restore a previous snapshot safely. *(restore reloads doc, resets history; snapshot left immutable)*
-   [x] Store simulation scenarios. *(named workload+faults on the AAL doc; exports/imports with it)*
-   [x] Store simulation run history. *(persisted `SimulationRun` via the repository seam)*

### 3.2 Visual architecture editor

-   [ ] Build the main architecture canvas.
-   [ ] Implement pan and zoom.
-   [ ] Implement component selection.
-   [x] Build a searchable component palette. *(search box filters by label/type/category)*
-   [x] Group components by category.
-   [x] Support drag-and-drop component creation.
-   [x] Support moving components.
-   [x] Support component configuration.
-   [x] Support component duplication. *(⌘/Ctrl+D or canvas toolbar button)*
-   [ ] Support component deletion.
-   [ ] Create directed connections between components.
-   [ ] Edit connections.
-   [ ] Delete connections.
-   [ ] Build a properties inspector for selected components.
-   [ ] Build a properties inspector for selected connections.
-   [ ] Implement undo.
-   [ ] Implement redo.
-   [ ] Show invalid/incomplete model states clearly.
-   [ ] Provide actionable validation messages.
-   [ ] Separate canonical architecture state from transient UI state.
-   [ ] Ensure canvas interactions remain usable as architecture size
    grows.

### 3.3 Initial component catalogue

Use a registry-driven component model so new component types can be
added without rewriting the editor.

  -----------------------------------------------------------------------
  Category                            Initial component types
  ----------------------------------- -----------------------------------
  Entry and networking                Client, DNS, Load Balancer, API
                                      Gateway, CDN, logical Firewall

  Application                         Generic Service, Worker, Scheduler,
                                      Serverless Function

  Data                                Relational Database, NoSQL
                                      Database, Cache, Object Storage,
                                      Search Index

  Messaging                           Message Queue, Event Stream /
                                      Pub-Sub Broker

  Resilience/deployment               Replica Group, Availability Zone /
                                      Region boundary; Circuit Breaker as
                                      policy or component where
                                      appropriate
  -----------------------------------------------------------------------

Checklist:

-   [ ] Define component categories.
-   [ ] Define component type identifiers.
-   [ ] Define display names and icons.
-   [ ] Define default configuration per component type.
-   [ ] Define configuration schema per component type.
-   [ ] Define component-specific validation.
-   [ ] Define simulation behaviour identifiers.
-   [ ] Define input/output ports if required by the connection model.
-   [ ] Keep component types vendor-neutral initially.
-   [ ] Allow optional provider metadata without making it mandatory.

Do not attempt to support every cloud vendor product in v1.

### 3.4 Connections

A connection represents a directed relationship between components.

-   [ ] Define connection IDs.
-   [ ] Define source and target component IDs.
-   [ ] Define connection type.
-   [ ] Support protocol or interaction type such as HTTP, gRPC, JDBC,
    event, queue, or replication.
-   [ ] Support an optional label.
-   [ ] Support optional estimated latency.
-   [ ] Support optional capacity or bandwidth.
-   [ ] Support optional request/event rate.
-   [ ] Support optional payload size.
-   [ ] Support timeout metadata where relevant.
-   [ ] Support retry metadata where relevant.
-   [ ] Validate connection endpoints.
-   [ ] Validate type compatibility where rules exist.

Do not require every connection field for every connection.

### 3.5 Architecture validation

-   [ ] Validate unique component IDs.
-   [ ] Validate unique connection IDs.
-   [ ] Validate known component types.
-   [ ] Validate component configuration.
-   [ ] Validate connection source endpoints.
-   [ ] Validate connection target endpoints.
-   [ ] Detect dangling connections.
-   [ ] Validate type-compatible relationships where defined.
-   [ ] Warn about suspicious topology such as isolated components.
-   [ ] Avoid blocking valid creative designs with non-critical
    warnings.
-   [ ] Validate AAL schema version compatibility.
-   [ ] Return structured validation issues.
-   [ ] Include severity in each issue.
-   [ ] Include stable error/warning code.
-   [ ] Include human-readable message.
-   [ ] Include affected entity IDs.

### 3.6 Simulation engine

Implement a deterministic, discrete-event simulation engine for a
simplified model of request/event flow. Keep simulation logic separate
from API and UI code.

-   [ ] Define workload entry points.
-   [ ] Configure arrival rate or request volume.
-   [ ] Propagate requests through connected components.
-   [ ] Model component processing latency.
-   [ ] Model component service capacity.
-   [ ] Model basic queueing.
-   [ ] Model saturation.
-   [ ] Calculate throughput.
-   [ ] Calculate average latency.
-   [ ] Calculate percentile latency where supported.
-   [ ] Calculate error/drop rate.
-   [ ] Calculate component utilization.
-   [ ] Identify likely bottlenecks.
-   [ ] Return time-series metrics.
-   [ ] Return per-component metrics.
-   [ ] Support a fixed random seed.
-   [ ] Ensure identical inputs and seed produce equivalent results.
-   [ ] Document simulation assumptions and limitations.

**Simulation is an educational/design approximation.** Do not claim
production-grade performance prediction. Clearly document queueing,
routing, concurrency, retries, timeouts, and metric assumptions.

### 3.7 Failure and resilience simulation

-   [ ] Simulate a component becoming unavailable.
-   [ ] Simulate reduced component capacity.
-   [ ] Simulate increased processing latency.
-   [ ] Simulate increased connection latency.
-   [ ] Simulate a connection becoming unavailable.
-   [ ] Simulate database unavailability.
-   [ ] Simulate message broker unavailability.
-   [ ] Configure recovery after a duration.
-   [ ] Model basic retry/timeout effects only where supported by the
    simulation model.
-   [ ] Show affected components.
-   [ ] Show degraded request paths.
-   [ ] Model cascading failures only to the extent supported and
    tested.

### 3.8 Observability and simulation results

-   [ ] Show simulation run configuration.
-   [ ] Show simulation run status.
-   [ ] Show overall throughput.
-   [ ] Show overall latency.
-   [ ] Show error/drop rate.
-   [ ] Show component utilization.
-   [ ] Show queue depth.
-   [ ] Highlight bottlenecks.
-   [ ] Allow component-level drill-down.
-   [ ] Show time-series charts.
-   [ ] Compare baseline and scenario results.
-   [ ] Display metric definitions.
-   [ ] Display units.
-   [ ] Display simulation time window.
-   [ ] Display assumptions behind computed metrics.

### 3.9 Import and export

-   [x] Export canonical AAL JSON.
-   [ ] Import AAL JSON.
-   [ ] Validate before import.
-   [ ] Show useful parse errors.
-   [ ] Show useful validation errors.
-   [ ] Preserve semantic model through export/import round-trip.
-   [ ] Consider YAML only after JSON is stable.

## 4. Explicitly out of scope for Phase 1

Do not implement these in Phase 1:

-   [ ] LLM-powered architecture generation.
-   [ ] AI chatbot or architecture copilot.
-   [ ] RAG, embeddings, vector database, agents, or MCP integrations.
-   [ ] Repository/codebase ingestion.
-   [ ] Automatic source-code dependency mapping.
-   [ ] Live cloud account integration or infrastructure discovery.
-   [ ] Actual infrastructure deployment.
-   [ ] Production-grade performance prediction.
-   [ ] Full packet-level network simulation.
-   [ ] Kubernetes cluster emulation.
-   [ ] Real-time multi-user collaboration.
-   [ ] Billing, subscriptions, or enterprise access controls.
-   [ ] Exhaustive vendor-specific component catalogue.

Keep extension points clean, but do not build these features now.

------------------------------------------------------------------------

# PART B --- ARTIMUS ARCHITECTURE LANGUAGE (AAL)

## 5. AAL v1 goals

AAL is the canonical, versioned representation of a system architecture.
The visual editor is an interface for editing AAL; it is not the source
of truth.

### AAL design requirements

-   [x] Use JSON as the canonical serialization for v1.
-   [x] Include an explicit schema version.
-   [x] Use stable IDs for systems, components, connections, scenarios,
    and runs.
-   [x] Support extensible metadata.
-   [x] Make component types registry-driven.
-   [x] Make component configuration schemas registry-driven.
-   [x] Implement structural validation.
-   [x] Implement semantic validation.
-   [x] Define unknown-field compatibility policy.
-   [x] Define schema versioning policy.
-   [x] Define migration policy.
-   [ ] Consider YAML as a later human-friendly import/export format.

### Illustrative AAL document

This is a conceptual example, not the final JSON Schema.

``` json
{
  "aalVersion": "1.0",
  "system": {
    "id": "ecommerce",
    "name": "E-Commerce Platform",
    "description": "Example online shopping system"
  },
  "components": [
    {
      "id": "api-gateway",
      "type": "api_gateway",
      "name": "API Gateway",
      "position": { "x": 400, "y": 100 },
      "config": {
        "capacityRps": 10000,
        "processingLatencyMs": 2
      },
      "metadata": {}
    },
    {
      "id": "order-service",
      "type": "service",
      "name": "Order Service",
      "position": { "x": 250, "y": 300 },
      "config": {
        "capacityRps": 2000,
        "processingLatencyMs": 25
      },
      "metadata": {}
    },
    {
      "id": "order-db",
      "type": "relational_database",
      "name": "Order Database",
      "position": { "x": 250, "y": 520 },
      "config": {
        "capacityRps": 1000,
        "processingLatencyMs": 12
      },
      "metadata": {}
    }
  ],
  "connections": [
    {
      "id": "gateway-to-order",
      "from": "api-gateway",
      "to": "order-service",
      "type": "synchronous",
      "protocol": "HTTP",
      "config": {
        "latencyMs": 5,
        "capacityRps": 5000
      }
    },
    {
      "id": "order-to-db",
      "from": "order-service",
      "to": "order-db",
      "type": "synchronous",
      "protocol": "JDBC",
      "config": {
        "latencyMs": 2,
        "capacityRps": 1000
      }
    }
  ],
  "scenarios": [],
  "metadata": {
    "createdWith": "Artimus"
  }
}
```

### AAL deliverables

-   [x] Formal JSON Schema for AAL v1.
-   [x] Component type catalogue.
-   [x] Component configuration schemas.
-   [x] Connection type catalogue.
-   [x] Semantic validation rules.
-   [x] Versioning and migration policy.
-   [x] Valid example documents.
-   [x] Invalid example documents.
-   [x] Parser/serializer implementation.
-   [x] Parser/serializer round-trip tests.

### Proposed top-level structure

-   [x] `aalVersion`
-   [x] `system`
-   [x] `components`
-   [x] `connections`
-   [x] Optional `groups`
-   [x] Optional `scenarios`
-   [x] `metadata`

### Proposed component model

Each component should contain:

-   [x] `id`
-   [x] `type`
-   [x] `name`
-   [x] `position`
-   [x] `config`
-   [x] `metadata`

### Proposed connection model

Each connection should contain:

-   [x] `id`
-   [x] `from`
-   [x] `to`
-   [x] `type`
-   [x] `protocol`
-   [x] `config`
-   [x] `metadata`

### Proposed simulation scenario model

-   [x] `id`
-   [x] `name`
-   [x] `workload`
-   [x] `durationSeconds`
-   [x] `seed`
-   [x] `faults`
-   [x] `overrides`
-   [x] `metadata`

Keep architecture topology separate from a particular simulation run
configuration.

------------------------------------------------------------------------

# PART C --- TECHNICAL DESIGN CHECKLIST

## 6. Technology stack --- recommendations to verify against the existing repo

These are defaults, not instructions to replace working technologies.

-   [ ] Inspect existing frontend stack before making changes.
-   [ ] Evaluate Next.js + TypeScript for the frontend.
-   [ ] Evaluate React Flow / XYFlow for visual graph editing.
-   [ ] Inspect existing backend before making changes.
-   [ ] Evaluate Python + FastAPI for backend APIs.
-   [ ] Evaluate Pydantic for contracts and validation.
-   [ ] Evaluate PostgreSQL + JSONB for canonical AAL persistence.
-   [ ] Use database migrations.
-   [ ] Keep simulation engine in a separate Python domain
    module/package.
-   [ ] Use Docker for local development.
-   [ ] Configure CI for lint, type checks, tests, and build.
-   [ ] Choose deployment target after the local MVP is stable.
-   [ ] Avoid microservices unless a concrete requirement justifies
    them.
-   [ ] Prefer a modular monolith initially.

### Suggested repository structure

``` text
artimus/
  apps/
    web/
  services/
    api/
  packages/
    aal-spec/
    simulation-engine/
    shared-contracts/
  docs/
    product/
    architecture/
    decisions/
    aal/
    simulation/
  infra/
  scripts/
```

Adapt this structure to the current repository. Do not restructure just
to match an example.

## 7. Backend/API checklist

Candidate API surface --- review and refine before implementation.

### Projects

-   [ ] `POST /api/v1/projects`
-   [ ] `GET /api/v1/projects`
-   [ ] `GET /api/v1/projects/{projectId}`
-   [ ] `PATCH /api/v1/projects/{projectId}`
-   [ ] Archive project endpoint/semantics.

### Architectures

-   [ ] `POST /api/v1/projects/{projectId}/architectures`
-   [ ] `GET /api/v1/architectures/{architectureId}`
-   [ ] `PUT /api/v1/architectures/{architectureId}`
-   [ ] `POST /api/v1/architectures/{architectureId}/validate`
-   [ ] Architecture import endpoint.
-   [ ] Architecture export endpoint.

### Versions

-   [ ] Create architecture snapshot endpoint.
-   [ ] List architecture versions endpoint.
-   [ ] Restore version endpoint.
-   [ ] Ensure restoring does not mutate the original snapshot.

### Simulation

-   [ ] Create simulation run endpoint.
-   [ ] Get simulation run status endpoint.
-   [ ] Get simulation results endpoint.

### API quality

-   [ ] Define request/response DTOs.
-   [ ] Define consistent error response envelope.
-   [ ] Add pagination where needed.
-   [ ] Add API versioning.
-   [ ] Do not expose internal domain objects directly.
-   [ ] Add API tests.

## 8. Data model checklist

Potential entities:

-   [ ] Project.
-   [ ] Architecture.
-   [ ] ArchitectureVersion.
-   [ ] SimulationScenario.
-   [ ] SimulationRun.
-   [ ] SimulationResult or result artifact.
-   [ ] User, only if authentication is included in v1.
-   [ ] Component type registry, potentially code-defined initially.

Data decisions:

-   [ ] Store canonical AAL document as JSONB initially.
-   [ ] Use relational tables for ownership, lifecycle, indexing, and
    queryable relationships.
-   [ ] Define simulation-result retention limits.
-   [ ] Define migration strategy.
-   [ ] Define backup/recovery approach appropriate for the MVP.

## 9. Non-functional requirements

### Reliability and correctness

-   [ ] Validate before save.
-   [ ] Validate before simulation.
-   [ ] Never silently discard unknown or invalid data.
-   [ ] Make simulation deterministic.
-   [ ] Document simulation assumptions.
-   [ ] Provide useful errors for malformed architecture documents.
-   [ ] Test critical paths.

### Performance

-   [ ] Establish a baseline using a representative architecture.
-   [ ] Set an initial editor responsiveness target.
-   [ ] Candidate target: editor remains responsive around 100
    components and 200 connections.
-   [ ] Measure validation time.
-   [ ] Measure simulation execution time.
-   [ ] Add progress/status or clear timeout handling for long
    simulations.
-   [ ] Downsample chart data where appropriate.

These are targets to measure, not guarantees.

### Security

-   [ ] Validate and sanitize all inputs.
-   [ ] Enforce project ownership if authentication exists.
-   [ ] Store secrets only in environment variables or a secret manager.
-   [ ] Apply upload size limits.
-   [ ] Validate imported files.
-   [ ] Never execute user-supplied code.
-   [ ] Never store credentials in architecture documents.

### Accessibility and usability

-   [ ] Make core actions keyboard-accessible where feasible.
-   [ ] Provide visible focus states.
-   [ ] Provide clear labels and error messages.
-   [ ] Make canvas controls discoverable.
-   [ ] Do not rely on colour alone to communicate status or errors.

------------------------------------------------------------------------

# PART D --- UX AND VISUAL REFERENCES

## 10. Product UX direction

Aim for a professional engineering workspace, not a generic admin
dashboard.

### Suggested layout

-   [ ] Left panel: component palette and project navigation.
-   [ ] Center: architecture canvas.
-   [ ] Right panel: selected component/connection inspector.
-   [ ] Top bar: project name, save status, undo/redo, validation,
    simulation controls.
-   [ ] Bottom or separate panel: simulation timeline, metrics, logs,
    and results.
-   [ ] Clear separation between design mode and simulation results.
-   [ ] Helpful empty, loading, error, and success states.
-   [ ] Readable diagrams and discoverable properties.
-   [ ] Consistent Artimus visual identity.
-   [ ] Avoid copying another product's exact design.

### Generated visual references

These are concept references for layout and interaction intent, not
pixel-perfect requirements.

![Artimus UI concept 1](artimus_md_assets/artimus-ui-reference-1.png)

![Artimus UI concept 2](artimus_md_assets/artimus-ui-reference-2.png)

When using this Markdown file outside the attached bundle, keep the
`artimus_md_assets` folder beside it so the images resolve.

------------------------------------------------------------------------

# PART E --- ACCEPTANCE CRITERIA AND TESTING

## 11. Functional acceptance checklist

-   [ ] **FR-01 Create architecture:** A project and blank architecture
    receive stable IDs and a valid initial AAL document.
-   [ ] **FR-02 Add/configure components:** Canonical model updates;
    invalid configuration receives actionable feedback.
-   [ ] **FR-03 Connect components:** Directed relationship renders and
    validates.
-   [ ] **FR-04 Save/reload:** Round-trip preserves the semantic model.
-   [x] **FR-05 Import/export:** Exported JSON validates and re-imports
    equivalently.
-   [ ] **FR-06 Validate architecture:** Issues include severity, stable
    code, message, and affected entity IDs.
-   [ ] **FR-07 Configure simulation:** Invalid scenario configuration
    is rejected before execution.
-   [ ] **FR-08 Run simulation:** Same input and seed produce equivalent
    results and metrics.
-   [ ] **FR-09 Failure scenarios:** Supported failure impacts are
    measurable and comparable to baseline.
-   [ ] **FR-10 Inspect results:** Metrics include definitions, units,
    time window, and assumptions.
-   [x] **FR-11 Version architecture:** Named snapshot can be restored
    without mutating the original snapshot. *(Snapshots drawer; contract-tested)*

## 12. Testing strategy

### AAL tests

-   [ ] Valid document tests.
-   [ ] Invalid schema tests.
-   [ ] Semantic validation tests.
-   [ ] Unknown component type tests.
-   [ ] Serialization/deserialization round-trip tests.
-   [ ] Version compatibility tests.
-   [ ] Migration tests.

### Editor tests

-   [ ] Add component.
-   [ ] Edit component.
-   [ ] Move component.
-   [ ] Delete component.
-   [ ] Create connection.
-   [ ] Edit connection.
-   [ ] Delete connection.
-   [ ] Undo/redo.
-   [ ] Save/reload.
-   [ ] Import/export.
-   [ ] Invalid model feedback.

### Simulation tests

-   [ ] Deterministic repeatability.
-   [ ] Single-component throughput.
-   [ ] Serial service-chain latency.
-   [ ] Capacity saturation.
-   [ ] Queue growth and drain.
-   [ ] Component outage.
-   [ ] Connection outage.
-   [ ] Recovery.
-   [ ] Baseline versus fault scenario.
-   [ ] Disconnected graph.
-   [ ] Cycles.
-   [ ] Fan-out.
-   [ ] Missing entry point.

### API/integration tests

-   [ ] Project lifecycle.
-   [ ] Architecture persistence.
-   [ ] Validation endpoint.
-   [ ] Simulation lifecycle.
-   [ ] Authorization if authentication is implemented.

------------------------------------------------------------------------

# PART F --- AI-READINESS (INTERFACES ONLY)

## 13. Future integration boundaries

Do not implement AI in Phase 1. Preserve these interfaces:

-   [ ] **Architecture command interface:** validated add, update,
    connect, disconnect, and remove operations.
-   [ ] **Architecture query interface:** structured topology,
    components, relationships, and configuration.
-   [ ] **Validation interface:** structured validation results.
-   [ ] **Simulation interface:** scenario execution and
    machine-readable results.
-   [ ] **Explanation interface:** metric definitions, assumptions, and
    component-level evidence.
-   [ ] **Version/diff interface:** structured architecture changes.

Future AI must not write arbitrary database updates. It should propose
structured operations that pass through the same domain validation as
user edits.

### Possible future AI workflows --- not Phase 1

-   [ ] User describes an e-commerce system; AI proposes an
    architecture.
-   [ ] User asks to add caching; AI proposes a validated architecture
    operation.
-   [ ] User asks what happens at 100K RPS; Artimus configures and runs
    a simulation.
-   [ ] User asks why a database is overloaded; AI interprets simulation
    metrics and evidence.
-   [ ] User asks to improve availability; AI proposes changes for
    validation and comparison.
-   [ ] User asks to compare two architectures; Artimus runs comparable
    simulations.

------------------------------------------------------------------------

# PART G --- IMPLEMENTATION ROADMAP

## 14. Milestone 0 --- Repository audit and decisions

-   [x] Inspect repository structure.
-   [x] Identify current frontend stack.
-   [x] Identify current backend stack.
-   [x] Identify database and migrations.
-   [x] Identify existing tests and CI.
-   [x] Identify implemented features.
-   [x] Identify reusable code.
-   [x] Produce repository map.
-   [x] Produce current-state architecture.
-   [x] Produce gap analysis against this checklist.
-   [x] Identify risks and missing decisions.
-   [x] Propose milestone-based backlog.
-   [x] Confirm technology choices.
-   [x] Get product-owner approval before structural changes.

**Exit criterion:** Product owner approves the implementation plan.

## 15. Milestone 1 --- AAL v1 and domain model

-   [x] Formalize AAL v1.
-   [x] Create JSON Schema.
-   [x] Define component registry.
-   [x] Define component configuration schemas.
-   [x] Define connection model.
-   [x] Define semantic validation rules.
-   [x] Define scenario model.
-   [x] Define schema versioning and migration policy.
-   [x] Create valid examples.
-   [x] Create invalid examples.
-   [x] Implement parser.
-   [x] Implement serializer.
-   [x] Add round-trip tests.
-   [x] Document AAL specification.

**Exit criterion:** AAL documents can be validated and round-tripped
without losing semantic information.

## 16. Milestone 2 --- Backend and persistence

-   [x] Implement project lifecycle. *(local-first: `ArtimusRepository` seam)*
-   [x] Implement architecture lifecycle. *(create / save / reload / delete / rename / duplicate)*
-   [x] Implement persistence. *(IndexedDB via `idb`, confirmed persisting across reloads)*
-   [x] Implement AAL validation. *(integrated on save/import via `@artimus/aal-spec`; HTTP endpoint lands with FastAPI)*
-   [x] Implement import. *(`parseAalText` → validated new architecture)*
-   [x] Implement export. *(`exportArchitectureJson`, canonical pretty JSON)*
-   [ ] Implement API error contracts. *(pending FastAPI slice)*
-   [ ] Add database migrations. *(pending Postgres; IndexedDB uses versioned `upgrade`)*
-   [ ] Add API tests. *(repository-contract + IO tests done; HTTP API tests pending)*
-   [ ] Document local setup and API contracts. *(API contracts pending FastAPI)*

**Exit criterion:** An architecture can be created, saved, retrieved,
validated, exported, and imported. ✅ **Met (local-first)** — verified in the
`/persistence.html` harness. The remaining unticked items are the deferred
**FastAPI + Postgres** backend slice (cloud sync), to be built behind the same
`ArtimusRepository` seam when needed.

## 17. Milestone 3 --- Visual editor

-   [x] Build workspace shell. *(dashboard + editor, hash router at site root)*
-   [x] Build component palette. *(catalogue grouped by category, lucide icons)*
-   [x] Build canvas. *(React Flow, custom AAL node)*
-   [x] Add components. *(drag-to-add from palette)*
-   [x] Move components. *(drag; positions folded into AAL on save)*
-   [x] Configure components. *(inspector: name, capacity, latency)*
-   [x] Delete components. *(Delete key + visible toolbar button)*
-   [x] Create connections. *(drag handle→handle → AAL connection)*
-   [x] Edit connections. *(inspector: type, protocol, latency/timeout/retries)*
-   [x] Delete connections.
-   [x] Build properties inspector.
-   [x] Implement undo/redo. *(snapshot history, keyboard + buttons)*
-   [x] Integrate validation feedback. *(live `@artimus/aal-spec`: issues panel, red ring, top-bar badge)*
-   [x] Integrate save/reload. *(explicit Save → IndexedDB; reopen restores)*
-   [x] Add editor tests. *(history, mapping, router, presentation — 44 tests)*

**Exit criterion:** A user can visually create and persist a valid
architecture.

## 18. Milestone 4 --- Simulation engine

-   [x] Define workload model. *(AAL `workload`: entry + arrivalRatePerSec)*
-   [x] Define scenario model. *(AAL `scenario`; `simulateScenario` consumes it)*
-   [x] Define simulation event model. *(result/metrics model; **analytical** flow model chosen over discrete-event for Phase 1 — see decision below)*
-   [x] Implement deterministic event loop. *(deterministic topological flow propagation; discrete-event mode deferred)*
-   [x] Implement capacity model. *(μ = capacityRps, utilization ρ = λ/μ, overload at ρ≥1)*
-   [x] Implement latency model. *(Rc = S/(1−ρ); end-to-end = slowest synchronous path)*
-   [x] Implement basic queueing approximation. *(M/M/1)*
-   [x] Calculate summary metrics. *(throughput, end-to-end latency, saturation, bottlenecks)*
-   [x] Calculate component metrics. *(λ, ρ, Rc, wait, status per component)*
-   [x] Add fixed-seed reproducibility. *(deterministic by construction; `seed` + `createRng` seam for future stochastic mode)*
-   [x] Add correctness tests. *(22 tests with hand-computed values: simulate/graph/rng)*
-   [x] Document simulation assumptions and limitations. *(`docs/simulation/SIMULATION_MODEL.md`)*

**Exit criterion:** A simple architecture can be simulated reproducibly. ✅ **Met** —
verified via the dev CLI on `examples/ecommerce-checkout.aal.json` (deterministic output).

> **Decision (M4 approach):** Phase 1 uses a **deterministic analytical model**
> (flow propagation + M/M/1 queueing), not a discrete-event simulator — fast,
> reproducible by construction, closed-form-testable. A seeded discrete-event mode
> (bursts/variance) can be added later and pairs with M6 failure injection.

## 19. Milestone 5 --- Simulation dashboard

-   [x] Add simulation controls. *(entry + arrival rate, pre-filled 1000 rps)*
-   [x] Show run status. *(healthy/saturated; auto-run on change)*
-   [x] Show overall metrics. *(throughput, end-to-end latency, saturation)*
-   [x] Show component-level metrics. *(per-component table: λ, ρ, status)*
-   [x] Add time-series visualization. *(load-sweep chart: throughput vs arrival rate, saturation knee)*
-   [x] Highlight bottlenecks. *(canvas coloring + worst-first marks in list)*
-   [x] Add component drill-down. *(select a node → λ/μ/ρ/wait/Rc detail card)*
-   [x] Add baseline comparison. *(capture a run, see throughput/latency deltas)*
-   [x] Label metric units and assumptions. *(panel footer + units)*
-   [x] Add UI tests. *(sim-view + sweep helpers; 57 web tests)*

**Exit criterion:** A user can understand how the model behaves under a
configured workload.

## 20. Milestone 6 --- Failure and recovery

-   [x] Implement component outage. — `applyFaults` removes the component + its edges.
-   [x] Implement connection outage. — removes just that edge.
-   [x] Implement capacity degradation. — scales `serviceRateRps` by `remainingFraction`.
-   [x] Implement latency degradation. — `latency_increase` (`factor` ×, `addMs` +).
-   [~] Implement recovery configuration. — **Deferred**: temporal auto-heal needs the stochastic/time-stepped mode (post-Phase-1). Steady-state "recovery" = re-run without the fault (healthy baseline).
-   [x] Visualize impacted components. — canvas overlay: outaged = dimmed + red dashed + `DOWN`; impacted = amber border (diffed via `computeImpactedComponents`).
-   [x] Compare baseline and failure runs. — Simulate panel runs healthy + degraded, shows "vs healthy" deltas.
-   [x] Add tests for supported failure modes. — 7 engine (`faults.test.ts`) + 8 web (`editor-fault-view.test.ts`).

**Exit criterion:** A user can compare normal and degraded scenarios. ✅ Met — faults are injected in the Simulate panel and the canvas/metrics show the degraded run against the healthy baseline.

## 21. Milestone 7 --- Hardening and public demo

-   [x] Improve UX and empty/error states. — Dashboard empty state offers one-click sample; editor handles loading/missing/error with a back path.
-   [x] Establish performance baseline. — `docs/performance/PERFORMANCE_BASELINE.md` (bundle sizes, runtime model, regression risks).
-   [x] Complete security review. — `SECURITY.md` (local-first threat model, import-boundary validation, reserved backend/AI boundaries).
-   [x] Complete documentation. — README rewritten (features, develop, deploy); docs tree indexed.
-   [x] Add example architectures. — `examples/ecommerce-checkout.aal.json` bundled into the app.
-   [x] Add demo data. — "Load sample" seeds the e-commerce checkout architecture into a project (validated through the import boundary).
-   [x] Deploy a usable demo. — `vercel.json` (static SPA, `apps/web/dist`); `npm run build` verified. Push + connect-to-Vercel is a one-step user action.
-   [x] Verify a new user can complete the core workflow. — create project → Load sample → edit → validate → Simulate (+faults) → save → reopen. Covered by the test guide + 67 web / 29 engine tests.
-   [~] Publish a short product walkthrough. — Walkthrough written in the handoff/test guide; a hosted public URL follows the user's Vercel deploy.

**Exit criterion:** A new user can complete the core Phase 1 workflow
without developer assistance. ✅ Met — "Load sample" gives a populated architecture in one click; the editor, simulate, and fault flows are self-explanatory with inline empty/error states.

------------------------------------------------------------------------

# PART H --- DECISIONS TO MAKE

## 22. Product and architecture decisions

Do not silently decide these. Ask Claude to present options,
recommendation, rationale, trade-offs, and whether the decision blocks
implementation.

-   [ ] Is authentication required for the first MVP, or can it be
    single-user initially?
-   [ ] Is Artimus initially web-only?
-   [ ] Which graph library best fits the editor interactions?
-   [ ] What is the smallest useful initial component catalogue?
-   [ ] Which simulation semantics are feasible for v1 without
    overstating accuracy?
-   [ ] Should small simulations run synchronously, with background jobs
    added only if necessary?
-   [ ] What is the initial deployment target and budget?
-   [ ] What architecture size should define the first performance
    target?
-   [ ] Which features are required for the first public demo versus
    later Phase 1 releases?

### Decision log

  -----------------------------------------------------------------------
  Decision                Current status          Notes
  ----------------------- ----------------------- -----------------------
  Phase 1 must work       Decided                 AI integration comes
  without AI                                      later

  Canonical architecture  Proposed                JSON-based AAL v1
  format                                          

  YAML support            Deferred                Consider after JSON
                                                  stabilizes

  Frontend                Proposed                Next.js + TypeScript;
                                                  inspect repo

  Backend                 Proposed                FastAPI; inspect repo

  Database                Proposed                PostgreSQL + JSONB

  Simulation              Proposed                Deterministic
                                                  discrete-event model

  Graph editor library    Open                    Evaluate React Flow /
                                                  XYFlow and alternatives

  Authentication          Open                    Decide based on first
                                                  release

  Deployment              Open                    Decide after local MVP
  -----------------------------------------------------------------------

Update this table as decisions are approved. Preserve decision history.

#### Decision addendum — 2026-12-06 (Session 1, repo audit)

| Decision | Status | Notes |
|---|---|---|
| Frontend framework | **Decided** | **Keep Vite SPA** (not Next.js). No SSR/SEO need; it's an app, pairs with a separate API. Preserves working code. |
| Backend strategy | **Decided** | **Local-first now** (editor + IndexedDB persistence behind a repository seam); **FastAPI + Postgres + Python at Milestone 2.** |
| Database | Proposed (unchanged) | PostgreSQL + JSONB, lands with M2. |
| Workspace layout | **Decided** | **Monorepo `artimus/`**; current app moved to `apps/web`; `packages/` (aal-spec, simulation-engine, shared-contracts) placeholders added; `services/api` at M2. |
| Graph editor library | **In evaluation** | Spike built both ways (React Flow 12.3.5 vs tldraw 5.2.5) at `/spike.html`. Awaiting product-owner pick. Existing seam (`CanvasRenderer`) makes either swappable. |
| Version control | **Decided** | Repo was unversioned; initialized git at monorepo root with a known-good snapshot commit. |

Carried-over items from the pre-Artimus plan to revisit later: tldraw backend may
be retired for React Flow (keep adapter behind the seam as fallback); node-deletion
was blocked (Artimus requires deletion — lift it); vendor-ish node types
(`redis`, `kafka`) remap to neutral `cache` / `event_stream` + provider metadata.

------------------------------------------------------------------------

#### Decision addendum — 2026-12-23 (post-Phase-1 grilling, round 1)

| Decision | Status | Notes |
|---|---|---|
| Positioning / motto | **Decided** | *"A flight simulator for system design — Design it. Load it. Break it. Explain it."* Simulate before you build. |
| Primary persona | **Decided** | **System-design learners & interview candidates first.** Working engineers/architects become the target once Phase 2 ingestion lands. |
| Project goal | **Decided** | **Portfolio + learning vehicle now**, real product kept possible. Implies: polished public demo, local-first, no accounts; backend only when a feature needs it (sharing, AI keys). |
| Personal notes in public repo | **Decided** | Part I personal sections moved to gitignored `PERSONAL_NOTES.md` (history not rewritten). Original brief `ARTIMUS_ALL_IN_ONE_MASTER.md` kept local, gitignored. |
| Legacy pre-AAL code | **Decided** | Remove unreachable spike/tldraw/zustand tree on a `chore/remove-legacy` branch before the command-interface extraction. |
| Future scope | **Decided** | Captured as a prioritized backlog in **PART L** so no idea is lost. |

#### Decision addendum — 2026-12-23 (grilling, round 2)

| Decision | Status | Notes |
|---|---|---|
| Phase order | **Decided** | Foundations (legacy cleanup → `applyCommand` → diff → explanation interface) → learner features → **Phase 3 AI** → **Phase 2 ingestion** (infra manifests first). |
| Backend | **Decided (reaffirmed)** | **Python + FastAPI** (+ Postgres when persistence is needed), chosen for the future AI feature set. Lands with Phase 3; the SPA stays local-first until then. Supersedes the "defer to TS" option. |
| Simulation modes | **Decided** | Add a seeded **stochastic / time-stepped mode alongside** the analytical one (analytical stays the fast default). Same AAL + fault model; agreement test on uncongested graphs. |
| Command interface | **Decided** | `commands/` module inside `@artimus/aal-spec`: `applyCommand(doc, cmd) → { ok, doc, issues }`. Errors reject (doc unchanged), warnings pass. Pure; caller supplies IDs. v1 ops: add/update/move/remove/duplicate component, connect/update/disconnect, add/update/remove scenario, updateSystem, all-or-nothing `batch`. Groups ops deferred to the Groups feature. Undo stays snapshot-based. |
| Public demo | **Decided** | Vercel static SPA; prepared (`docs/DEPLOY.md`), deployed by the owner in a later session. |

#### Decision addendum — 2026-12-23 (grilling, round 3)

| Decision | Status | Notes |
|---|---|---|
| Phase order | **Decided (flipped, supersedes round 2)** | Foundations → learner features (placement TBD, round 4) → **Phase 2 ingestion** → **Phase 3 AI**. Matches the PRD numbering; gives the AI real systems to reason about. |
| AI tool execution | **Decided** | FastAPI orchestrates model calls, prompts, keys, tracing and evals; **tools run client-side in TS** (`applyCommand`, validate, simulate, diff). Evals run the TS packages headlessly via a Node CLI. Node sidecar only if a server-only workflow appears. |
| Schema sync | **Decided** | Zod → `AAL_JSON_SCHEMA.json` → Pydantic via `datamodel-code-generator`; CI fails on drift. Never hand-edit server models. |
| AI provider | **Decided** | Claude only, official Anthropic Python SDK, latest models (Opus/Sonnet 5.5 reasoning, Haiku 5.5 cheap tasks); thin internal `LlmClient`; no LangChain-style framework. Strict tool schemas, prompt caching. |
| Demo AI cost | **Decided** | **Bring-your-own-key** only; FastAPI proxies the visitor's key without storing it. |
| Learner feature order | **Decided** | Templates → PNG/SVG export → stochastic mode → retries/timeouts/breakers → availability + SPOF → cost → challenge mode → share links (URL fragment). |
| AAL versioning | **Decided** | Optional additive fields → minor bump (1.1, …), no migration, spec changelog + per-version round-trip test. Breaking → 2.0 with written migration. |
| Explanation interface | **Decided** | Engine returns per-component evidence (λ, μ, ρ formula inputs, upstream contribution shares, bottleneck reason) + exported metric-definitions registry (name, unit, formula, assumptions) used by UI tooltips and future AI. |

#### Decision addendum — 2026-12-23 (grilling, round 4 — Phase 2 scope)

| Decision | Status | Notes |
|---|---|---|
| Learner feature placement | **Decided** | **Split.** Before Phase 2: templates, PNG/SVG export, stochastic mode, availability + SPOF. After Phase 2 / before Phase 3: retries/timeouts/breakers, cost, challenge mode, share links. |
| Ingestion runtime | **Decided** | Local TS CLI in new `packages/ingest` (`npx artimus ingest ./repo -o system.aal.json`) through `applyCommand` + validation; output loads via existing import. Parses files only, never executes repo code. No server. |
| Ingestion source order | **Decided** | `docker-compose` → Kubernetes manifests → Terraform → source code. |
| Compose mapping | **Decided** | Data-driven image→catalogue rule table; unknown → generic `service` + `metadata.provider`; connections from `depends_on` + hostnames in env URLs; catalogue defaults marked as assumed. |
| Auto-layout | **Decided** | Pulled into Phase 2 prerequisites: pure `layoutDocument(doc)` (ELK), used by the CLI and an editor button. |
| Provenance & re-ingest | **Decided** | `metadata.source = { file, line, detector, confidence }`; re-ingest merges via `diffDocuments`, preserving manual edits and flagging (not deleting) removed entities. |
| Phase 2 fixtures | **Decided** | Trimmed, pinned public samples (awesome-compose stacks + one polyglot k8s demo) committed with source/license README. Bar: renders, validates with no errors, simulates. |
| Source-code language | **Deferred** | Decide after manifest ingestion ships, from fixture gaps. Early lean: Python or Java (Spring). |

#### Decision addendum — 2026-12-23 (grilling, round 5 — final)

| Decision | Status | Notes |
|---|---|---|
| Milestone plan | **Decided** | M8 Foundations → M9 Learner I → M10 Phase 2 Ingestion → M11 Learner II → M12 Phase 3 AI (PART M §35–§39). One branch per slice. |
| CI | **Decided** | GitHub Actions: `npm run verify` + `npm run build` on push/PR; later schema-drift (Zod→JSON Schema), Pydantic drift + pytest from M12. First M8 task. |
| E2E | **Decided** | Playwright, 3–5 smoke flows against the production build, in CI. |
| Diff semantics | **Decided** | `diffDocuments(a, b, { includeLayout? })` → `{ added, removed, changed: [{ id, kind, fieldPaths: [{ path, before, after }] }] }`; match by ID; position-only changes ignored by default. |
| Per-milestone design | **Decided** | Detailed internals (stochastic semantics, cost data source, challenge grading, Phase 3 workflow order + evals) settled by a short grilling at each milestone start, recorded here. |

#### Decision addendum — 2026-12-25 (grilling, round 6 — rest of Phase 2)

| Decision | Status | Notes |
|---|---|---|
| Execution | **Decided** | Remaining M8 slices, M9, M10 built back-to-back on `phase-2` (branch per slice, CI green before next); one consolidated test list at the end; owner ticks and merges `phase-2` → `main`. |
| Diff UI | **Decided** | Snapshots panel "Compare to current": added/removed/changed list (field before → after); canvas tints added (green) / changed (amber) while open. |
| Stochastic semantics | **Decided** | Request-level DES, Poisson arrivals, seeded. Component = c parallel workers, c = max(1, round(capacityRps × processingLatencyMs / 1000)); exponential service, mean = processingLatencyMs. Sync fan-out parallel wait-all (mirrors analytical); async fire-and-forget. 60 s sim, 10 % warm-up, 1 s buckets; Web Worker; event cap + warning. Analytical unchanged (M/M/1, conservative); divergence documented. |
| AAL 1.1 | **Decided** | Optional: component `replicas` (int ≥ 1, availability only; `capacityRps` stays total), `availability` (0–1, per-type default), `queueCapacity` (default unbounded; drops when full); connection `timeoutMs` → timeouts count as errors (stochastic); fault `startSeconds`/`durationSeconds` (temporal recovery). |
| Availability & SPOF | **Decided** | A_eff = 1 − (1 − A)^replicas (independent, perfect failover); system = product over components sync-reachable from entry; SPOF = sync-reachable with replicas = 1. Defaults (assumptions): client/DNS/CDN/object storage 0.9999 · LB/gateway/queue/stream 0.9995 · service/worker/DBs/cache 0.999. |
| Templates | **Decided** | Six PRD systems bundled + in `examples/`, dashboard "New from template", each with a scenario; CI checks validate + simulate. |
| Image export | **Decided** | `html-to-image`; Export menu: AAL JSON / PNG / SVG; full diagram incl. current overlay. |
| Auto-layout | **Decided** | `elkjs` layered L→R in new `@artimus/layout`; lazy-loaded in the editor; Auto-layout = one undo step (batch of `moveComponent`). |
| Ingest CLI | **Decided** | `packages/ingest`, unpublished; `npm run ingest -- <dir> -o out.aal.json [--merge prev.aal.json]`. compose (`yaml`), k8s raw manifests (workloads/Service/Ingress/HPA), Terraform via own HCL block scanner (AWS + common GCP/Azure); infra-only resources ignored; Helm/Kustomize out of scope. |
| Re-ingest merge | **Decided** | Match by provenance key; manual edits win; new entities added; vanished → `metadata.ingest.stale = true` + `INGEST_STALE` warning. Never delete. |
| Fixtures | **Decided** | 3 awesome-compose stacks + microservices-demo k8s + one small Terraform example; trimmed; source/commit/license README. |
| Phase 2 done | **Decided** | Manifest ingestion + written source-language recommendation (owner decides; no source parser in Phase 2). |

------------------------------------------------------------------------

#### Decision addendum — 2026-12-29 (round 7 — Phase 2 scope correction)

| Decision | Status | Detail |
|---|---|---|
| Phase 2 "done" | **Decided (supersedes round 6)** | Manifest ingestion alone is not Phase 2. Source code → components, dependencies, end-to-end flows is required. |
| Languages | **Decided** | **Python and Java first.** Other languages later; files in them are reported as not read, never silently dropped. |
| Code graph | **Decided** | Artimus owns a small versioned code graph (Phase 4's HLD→LLD zoom reads the same graph). The system diagram is a summary of it. |
| SpannerCG | **Deferred to Phase 4** | To be explored there (Phase 4 scope §4.2), not in Phase 2. |
| API path view | **Decided** | Click an API → its path is enlarged and highlighted, the rest dims. Part of Phase 2. |
| Multi-repo projects | **Later** | One repository with several services is shown end to end in Phase 2. Grouping several repositories into one project is backlog (§34.8). |
| Boundary with Phase 4 | **Decided** | Phase 2: graph, system design, flows. Phase 4: semantic zoom, class/method views, sequence diagrams, impact analysis. |

#### Decision addendum — 2026-12-30 (roadmap order)

| Decision | Status | Detail |
|---|---|---|
| Order | **Decided (owner)** | The HLD→LLD zoom (Phase 4, M13) is built before the AI features (Phase 3, M12). |
| AI in Phase 4 | **Follows from the order** | The AI questions in the Phase 4 scope (§4.10, Milestone 6) stay with the AI milestone. M13 uses no AI. |
| M13 design | **Decided (owner)** | All 11 recommendations accepted; see the next addendum. |

#### Decision addendum — 2026-12-30 (M13 design)

| Decision | Detail |
|---|---|
| Scope | Four parts: code map, service zoom, class view, sequence view. Change impact, design-vs-code drift, and AI questions come later. |
| Reader | Artimus's own reader. SpannerCG is not used now; look again if many more languages are needed. |
| Where the code map lives | Inside the same `.aal.json`: names, parameters, and line numbers, no source code. Share links always leave it out. |
| Grouping | By role: entry points, business logic, data access, outside calls. Unclear classes go under "Other", never guessed. |
| Python files without classes | The file is the box and its functions are listed inside. |
| Zooming | Double-click goes in. Breadcrumbs, Back, and Esc go out to the same place. The wheel only changes the size. |
| Hidden at first | Getters, setters, data classes, and configuration, with a switch to show them. |
| Uncertain calls | All possible implementations are shown as "one of". Calls that cannot be followed are listed as gaps. |
| Editing | View-only, and only for designs made from code. |
| Opening code | Line numbers open VS Code. The folder is set once and stays in the browser. |

# PART I --- LEARNING & SCOPE CONTROL

> Personal execution notes (priorities, weekly rhythm) were moved to a local,
> gitignored `PERSONAL_NOTES.md` on 2026-12-23 — this repository is public.

## 25. Cohort learning and Artimus application map

The cohort drives learning. Artimus provides a practical application
target, but the product roadmap should not be forced to implement every
lesson immediately.

-   [ ] Maintain a learning log.
-   [ ] Record the cohort module/topic.
-   [ ] Record the core concept learned.
-   [ ] Complete a small exercise.
-   [ ] Note a possible Artimus application.
-   [ ] Mark whether that application belongs to Phase 1 or a later AI
    phase.

  ------------------------------------------------------------------------
  Cohort topic       What to           Possible Artimus  Timing
                     understand        application       
  ------------------ ----------------- ----------------- -----------------
  LLM fundamentals   Tokens, context   Explain           Later
                     windows,          architectures or  
                     inference,        produce           
                     structured        structured AAL    
                     output, model     proposals         
                     selection/cost                      

  Embeddings and RAG Chunking,         Retrieve          Later
                     retrieval, hybrid architecture      
                     search,           patterns and      
                     reranking,        design references 
                     evaluation                          

  Tool/function      Schemas, tool     Propose validated Later
  calling            contracts,        architecture      
                     validation, safe  commands          
                     execution                           

  Agents/workflows   State, planning,  Guided            Later
                     tool use,         architecture      
                     retries, human    workflows         
                     approval                            

  Evaluation         Test datasets,    Measure           Later
                     quality metrics,  architecture      
                     regression        generation        
                     evaluation        quality           

  Observability      Tracing, latency, Trace future AI   Later
                     token usage,      requests and tool 
                     failure analysis  executions        
  ------------------------------------------------------------------------

## 27. Scope-control rules

-   [ ] No new side projects during this execution period.
-   [ ] No AI implementation in Phase 1; interfaces only.
-   [ ] Do not add features unless they support a Phase 1 workflow or
    are an essential dependency.
-   [ ] Label backlog items P0 (required), P1 (valuable enhancement), or
    P2 (later phase).
-   [ ] Do not change AAL casually; version it and document migrations.
-   [ ] Claude must inspect existing code before modifying it.
-   [ ] Every implementation task needs acceptance criteria and tests.
-   [ ] A feature is not done until implemented, tested, and documented.
-   [ ] Avoid unrelated refactoring during feature work.

------------------------------------------------------------------------

# PART J --- WORKING WITH CLAUDE

## 28. Working agreement for every implementation task

### Before coding

-   [ ] Restate the task and acceptance criteria.
-   [ ] Identify relevant files and modules.
-   [ ] Explain the proposed approach.
-   [ ] Identify API/schema changes.
-   [ ] Identify risks and dependencies.
-   [ ] Ask only essential clarification questions.

### During coding

-   [ ] Make the smallest coherent change.
-   [ ] Follow existing project conventions.
-   [ ] Avoid unrelated refactoring.
-   [ ] Add or update tests.
-   [ ] Update documentation when contracts or behaviour change.
-   [ ] Avoid unnecessary libraries and infrastructure.

### After coding

-   [ ] Summarize implemented behaviour.
-   [ ] List files created or changed.
-   [ ] List API or schema changes.
-   [ ] Report tests run and results.
-   [ ] Report known limitations.
-   [ ] Provide manual verification steps.
-   [ ] Recommend the next task.
-   [ ] Update this checklist accurately.

### Reusable task prompt

``` text
Implement only this task: [TASK NAME]

Context:
[WHY THIS TASK IS NEEDED]

Acceptance criteria:
- [CRITERION 1]
- [CRITERION 2]
- [CRITERION 3]

Before coding, inspect relevant files and summarize the approach, dependencies, and risks. Preserve existing behaviour and avoid unrelated refactoring. Add/update tests and documentation.

After implementation, report changed files, tests run and results, known limitations, manual verification steps, and the next recommended task.

Update ARTIMUS_MASTER_CHECKLIST.md. Only mark items complete when they pass their acceptance criteria, tests, and documentation requirements.
```

## 29. Suggested repository documentation

-   [ ] `docs/product/PRD.md`
-   [ ] `docs/product/USER_FLOWS.md`
-   [ ] `docs/product/SCOPE_AND_NON_GOALS.md`
-   [ ] `docs/architecture/SYSTEM_ARCHITECTURE.md`
-   [ ] `docs/architecture/DATA_MODEL.md`
-   [ ] `docs/architecture/API_CONTRACTS.md`
-   [ ] `docs/architecture/ADR/`
-   [ ] `docs/aal/AAL_SPECIFICATION.md`
-   [ ] `docs/aal/AAL_JSON_SCHEMA.json`
-   [ ] `docs/aal/COMPONENT_CATALOGUE.md`
-   [ ] `docs/aal/VALIDATION_RULES.md`
-   [ ] `docs/simulation/SIMULATION_MODEL.md`
-   [ ] `docs/simulation/METRIC_DEFINITIONS.md`
-   [ ] `docs/simulation/ASSUMPTIONS_AND_LIMITATIONS.md`
-   [ ] `docs/delivery/ROADMAP.md`
-   [ ] `docs/delivery/BACKLOG.md`
-   [ ] `docs/delivery/MILESTONE_STATUS.md`
-   [ ] `docs/delivery/TEST_STRATEGY.md`
-   [ ] `docs/delivery/LOCAL_SETUP.md`

Avoid multiple competing copies of the same specification. This
checklist remains the top-level progress tracker.

## 30. Git and change management

-   [ ] Use main plus short-lived feature branches.
-   [ ] Make small, descriptive commits.
-   [ ] Never commit secrets, tokens, private datasets, or employer
    code.
-   [ ] Run tests before merging.
-   [ ] Keep migrations version-controlled.
-   [ ] Record significant technical decisions as ADRs.
-   [ ] Avoid broad refactors during feature implementation.
-   [ ] Keep a known-working state that can be restored.

Suggested commit messages:

``` text
feat(aal): define component schema
feat(editor): add component palette
feat(simulation): implement deterministic event loop
test(aal): add semantic validation cases
docs(simulation): document latency assumptions
```

------------------------------------------------------------------------

# PART K --- DEFINITION OF DONE

## 31. Phase 1 completion checklist

Phase 1 is complete only when a user can:

-   [ ] Create a project.
-   [ ] Create an architecture.
-   [ ] Add and configure components.
-   [ ] Connect components.
-   [ ] Validate the architecture.
-   [ ] Save and reload it.
-   [x] Export and import AAL JSON.
-   [ ] Configure a workload scenario.
-   [ ] Run a deterministic simulation.
-   [ ] Inspect global metrics.
-   [ ] Inspect component-level metrics.
-   [ ] Introduce supported failure scenarios.
-   [ ] Compare baseline and failure results.
-   [ ] Read documentation explaining AAL.
-   [ ] Read documentation explaining simulation assumptions and
    limitations.

## 32. 90-day outcome checklist

-   [ ] AI Engineering cohort progress is consistent.
-   [ ] Core AI concepts are understood, not merely watched.
-   [ ] Artimus has a stable AAL specification.
-   [ ] Artimus has a functional visual editor.
-   [ ] Artimus can save, load, validate, import, and export
    architectures.
-   [ ] Artimus has a useful first deterministic simulation workflow.
-   [ ] Failure simulation is implemented if time and scope allow.
-   [ ] Artimus has tests and documentation.
-   [ ] AI integration boundaries are documented for the next phase.
-   [ ] A working demo can be shown.

**The goal is not to promise that every ambitious feature will be
complete in 90 days. The goal is to finish a coherent, tested foundation
while progressing through the AI Engineering cohort.**

------------------------------------------------------------------------

## 33. Progress log

Use this section to record meaningful progress over time.

| Date | Milestone / task | What changed | Tests / evidence | Next step |
|---|---|---|---|---|
| 2026-12-06 | M0 Repository audit | Audited architecture-canvas; produced gap analysis + old-vs-new plan comparison; scaffolded `artimus/` monorepo (app → `apps/web`), git-initialized with snapshot; built React Flow vs tldraw editor spike at `/spike.html`. | `npm run verify:web` clean (boundaries + typecheck); `/` and `/spike.html` serve HTTP 200. | Product owner picks editor library → start M1 (AAL v1). |
| 2026-12-06 | M1 AAL v1 (core) | Editor lib decided: **React Flow primary, tldraw parked** (drag fix landed). Built `@artimus/aal-spec`: v1 types + Zod schema, semantic component/connection catalogue (19 types, vendor-neutral), scenario model, structural+semantic validation (coded issues), parser/serializer, valid+invalid fixtures. npm workspaces activated. | `aal-spec` typecheck clean; **14/14 vitest pass**; `apps/web` still verifies clean post-hoist. | M1-docs. |
| 2026-12-06 | M1 AAL v1 (docs) | Added `docs/aal/`: `AAL_SPECIFICATION.md`, `COMPONENT_CATALOGUE.md`, `VALIDATION_RULES.md`, and `AAL_JSON_SCHEMA.json` (generated from Zod via `npm run emit:schema`, draft 2020-12). Resumed in VS Code plugin; GitHub remote configured (not pushed). | Schema is valid JSON (7.8 KB) & regenerates from source; typecheck + 14/14 tests still pass. | **Awaiting owner confirm to tick M1 boxes**, then M2 (local-first persistence). |
| 2026-12-12 | M2 Backend & persistence (local-first) | Built persistence core behind `ArtimusRepository` seam: `InMemoryRepository` + `IndexedDbRepository` (via `idb`), projects/architectures/versions lifecycle, `io.ts` import/export validated through `@artimus/aal-spec`. Minimal test UI at `/persistence.html`. FastAPI+Postgres cloud slice deferred behind the same seam. | **22/22 vitest pass** (shared repository-contract against both impls + IO); typecheck + boundary clean; owner-verified data persists across reloads in the browser. | Merge `feat/m2-persistence` → `main`, push; start **M3 (visual editor, React Flow)** incl. lucide component icons. |
| 2026-12-20 | M4 Simulation engine | `@artimus/simulation-engine` — deterministic analytical model (flow propagation + M/M/1 queueing) over AAL: per-component λ/ρ/Rc/status, summary throughput/end-to-end-latency/bottlenecks/saturation; graph compiler with dangling-edge + cycle handling; seeded PRNG seam; dev CLI; `docs/simulation/SIMULATION_MODEL.md`. | **22/22 vitest pass** (hand-computed values); typecheck clean; CLI verified on the e-commerce sample. | **M5 — Simulation dashboard** in the editor: editable workload (predefined default rate) → run → metrics overlaid on canvas + results panel. |
| 2026-12-18 | M3 Visual editor (React Flow) | Built in 4 owner-confirmed slices on branches merged to `main`: (1) shell + iconed palette + canvas + drag-to-add; (2) dashboard (projects/architectures lifecycle) + hash router at site root + connections + delete (old tldraw app retired); (3) properties inspector + live validation (issues panel, red-ring, top-bar badge) + semantic edge styling; (4) undo/redo (snapshot history, keyboard + buttons) + editor tests. Added `LEARNME.md` + `examples/ecommerce-checkout.aal.json`. | **44/44 vitest pass** (repository/IO + history/mapping/router/presentation); typecheck + boundary clean; owner-verified create→connect→edit→validate→save→reopen + undo/redo. | **M4 — Simulation engine** in `packages/simulation-engine`: deterministic fixed-seed event loop, capacity/latency/queueing, metrics. |
| 2026-12-20 | M5 Simulation dashboard | In-editor Simulate mode: Edit/Simulate toggle, editable entry + default workload rate (1,000 rps), canvas utilization overlay (color + ρ badge), results panel (summary, component drill-down, warnings), load-sweep chart (throughput vs rate, saturation), baseline compare. | **57 web tests** pass; typecheck + boundary clean; owner-verified. | Merge `feat/m5-dashboard` → `main`; start **M6 — failure & recovery**. |
| 2026-12-20 | M6 Failure & recovery | Faults as AAL document transforms (`applyFaults`): component/connection outage, capacity degradation, latency increase; engine runs on the degraded doc. UI: `FaultsEditor`, `fault-view.ts` (`computeImpactedComponents`), canvas DOWN/impacted overlay, "vs healthy" compare in the simulate panel. Temporal auto-recovery deferred to a future stochastic mode. | **7 engine + 8 web fault tests** (29 engine / 65 web total); typecheck clean. | Merge `feat/m6-failure` → `main`; start **M7 — hardening & public demo**. |
| 2026-12-20 | M7 Hardening & public demo | Dashboard "Load sample" (bundled e-commerce AAL, validated through the import boundary) + richer empty state; `vercel.json` static-SPA deploy (build verified); `SECURITY.md`; `docs/performance/PERFORMANCE_BASELINE.md`; README rewrite; root `build`/`verify` scripts; `docs/TESTING_GUIDE.md`, `docs/FEATURES.md`, `AI_HANDOFF.md`. | **67 web + 14 aal-spec + 29 engine = 110** tests pass; typecheck + boundary clean; `npm run build` succeeds. | Phase 1 complete. Push + connect Vercel when the user is ready; Phase 2 candidates in `AI_HANDOFF.md` §8. |
| 2026-12-23 | PRD gap closure | Closed the remaining product gaps found in a PRD audit (3 branches merged to `main`): (1) searchable palette + component duplication (⌘D) [§3.2]; (2) snapshot/version-history UI wiring the existing seam [§3.1, FR-11]; (3) simulation scenarios (on the AAL doc) + persisted run history (new `SimulationRun` entity, IndexedDB schema v2) [§3.1]. Added `docs/VISION_AND_ROADMAP.md` (Phase 1→2→3 + §13 AI-readiness interface map). Remaining §3 gaps (percentile/drop-rate/time-series/queue-depth) are the deliberate analytical-vs-discrete-event deferral → future stochastic mode. | **73 web + 14 aal-spec + 29 engine = 116** tests pass; typecheck + boundary clean; `npm run build` succeeds. | Phase 1 scope substantially complete. Next: extract the §13 command interface, then Phase 2 (codebase intelligence). |
| 2026-12-23 | Positioning & future scope | Grilling round 1: motto, primary persona (learners/interview), project goal (portfolio + learning) recorded in PART H; personal Part I sections moved to gitignored `PERSONAL_NOTES.md`; original brief gitignored; future-scope backlog added as PART L §34. | Docs only. | Grilling round 2 → `chore/remove-legacy` → command interface. |
| 2026-12-23 | M8 slice 1 — remove legacy | Deleted unreachable pre-AAL tree (39 src files: spike, tldraw adapter, old canvas/store/parser/models/types/renderer, persistence demo), `spike.html`, `persistence.html`, stale `apps/web/{HANDOFF.md,package-lock.json}`; uninstalled tldraw, @tldraw/tlschema, zustand, cva, clsx, tailwind-merge, direct zod. Boundary check repurposed: storage (`idb`) confined to `src/persistence/`. Docs point at PART M + `phase-2` branching. | `npm run verify`: 73 web + 14 aal-spec + 29 engine = 116 pass; build OK (bundle unchanged — dead code was already tree-shaken; slice 7 addresses size). | M8 slice 2 — CI (GitHub Actions). |
| 2026-12-23 | M8 slice 2 — CI | `.github/workflows/ci.yml`: on push to `main`/`phase-2`, PRs, manual — Node 22, `npm ci`, `npm run verify`, `npm run build`, upload `dist`. Found + fixed a pre-existing broken lockfile (missing `idb`; no rolldown/Tailwind native bindings — npm/cli#4828) by regenerating it (minor in-range bumps: esbuild 0.28, rollup 4.71, postcss 8.5.35). Added `.nvmrc`; documented Node ≥ 22.12. | Clean `npm ci` + verify (116 pass) + build on Node 22.24 locally; first GitHub run on `phase-2` push. | M8 slice 3 — Playwright smoke. |
| 2026-12-23 | M8 slice 3 — E2E smoke | Playwright (`apps/web/e2e/`), 5 flows vs the production build: load sample; palette DnD + connect + save + reload; simulate metrics; component outage → DOWN; import boundary (invalid rejected, valid opens). Typechecked via `typecheck:e2e` (part of `verify`); CI installs Chromium and runs after build, uploads report on failure. Found: **no export control in the UI** (`exportArchitectureJson` unwired; PRD §3.9; FEATURES.md corrected) — export flow uncovered until wired. | 5/5 pass; 30/30 with `--repeat-each=6`; mutation check (broke DOWN label) → test fails as expected. | Wire export UI (proposed) → M8 slice 4 `applyCommand`. |
| 2026-12-23 | Export AAL JSON (PRD §3.9 gap) | Editor top-bar **Export** button: downloads the current doc incl. unsaved edits + live positions as `<slug>.aal.json` via `exportArchitectureJson`; pure `exportFileName` (slug from system name → id → `architecture`); `downloadTextFile` browser helper. FEATURES/TESTING_GUIDE updated. | 4 new unit tests (77 web); new e2e export → re-import round-trip (6/6; 30/30 with `--repeat-each=5`); visual check of top bar at 1280px. | M8 slice 4 — `applyCommand`. |
| 2026-12-23 | M8 slice 4 — command interface | `@artimus/aal-spec`: `applyCommand` (13 ops incl. all-or-nothing `batch`), `checkAalDocument` (Zod structural + semantic, entity-scoped messages), builders (`createComponent`, `duplicateComponent`, `uniqueName`) moved from the web app. Policy: reject unknown entities and *introduced* errors; pre-existing errors never block; warnings pass. Editor: single `dispatch`; no inline doc edits remain; deletion via `onBeforeDelete` batch (veto on reject); rejection banner; live validation now also shows structural errors. **Bug fixed:** unchanged inspector re-commit on blur created an undo step (first Undo did nothing) — no-op commands now skipped. `SCENARIO_BAD_ENTRY` message names the scenario. Docs: `docs/aal/COMMANDS.md`. | aal-spec 14→49 tests (35 command/builder; 3 mutation checks caught); web 73; e2e 8/8 (new: refused delete, inspector undo), 32/32 with `--repeat-each=4`; no-op fix mutation-checked. | M8 slice 5 — `diffDocuments`. |
| 2026-12-25 | M8 slice 5 — AAL diff | `diffDocuments` + `componentChangeSets` in `@artimus/aal-spec` (id-matched, leaf field paths, layout ignored by default). Snapshots panel **Compare** → `DiffView` (added/removed/changed before → after) + canvas rings (added green, changed amber; take precedence over the selection ring). Docs: `docs/aal/DIFF.md`. | 8 diff tests (aal-spec 57); e2e 9/9 (new: snapshot compare); tint assertion mutation-checked (first version passed by coincidence — data accent is also amber — fixed). | Slice 6 — explanations. |
| 2026-12-25 | M8 slice 6 — explanations | Engine: `METRIC_DEFINITIONS`, `MODEL_ASSUMPTIONS`, `explainComponent(doc, result, id, { faults })` → inflows with shares, substituted formulas, plain-language reasons (overload + fix, queueing multiplier, bottleneck rank, fan-in, uncapped, unreachable). Result contract unchanged (derived post-run). UI: drill-down **Why / Load comes from / Calculation**, hover definitions on metric labels, collapsible model assumptions. | 6 engine tests (35); e2e 10/10 (new: explanation); visual check of drill-down. | Slice 7 — code-split. |
| 2026-12-25 | M8 slice 7 — code-split (M8 complete) | `EditorApp` lazy-loaded via `React.lazy` + `Suspense` ("Loading editor…"). Initial JS 348 kB (105 kB gzip) + editor chunk 261 kB (81 kB gzip), was one 593 kB chunk; Vite >500 kB warning gone. Perf baseline doc updated. | verify + e2e 10/10 against the split production build. | **M9** — templates. |
| 2026-12-25 | M9 slice 1 — AAL 1.1 + availability/SPOF | AAL **1.1** (additive): component `replicas`, `availability`, `queueCapacity`; fault `startSeconds`/`durationSeconds`; catalogue per-type assumed availability + `baseAvailabilityOf`; JSON Schema regenerated; spec changelog. Engine `computeAvailability` (Π of 1 − (1 − A)^r over the sync serving path; SPOF = single replica on it; nines, downtime/yr, weakest link). UI: Inspector Replicas / Availability / Queue capacity; Simulate **Availability** card with clickable SPOF chips; SPOF tag on nodes. | aal-spec 68 (+11 AAL 1.1), engine 40 (+5 availability); e2e 12/12 (new: SPOF → replicas removes it; replicas 0 refused); visual check. | Slice 2 — templates. |
| 2026-12-25 | M9 slice 2 — templates | Six PRD systems as AAL 1.1 documents (`src/assets/templates/`, identical copies in `examples/templates/`), each with a peak scenario, realistic replicas, and `metadata.template` (title, tags, "what to learn"). Left→right layered layout. Dashboard **Templates** button + empty-state "Browse templates" open a gallery; picking one goes through the import validation boundary. Sample loading shares the same path. | web 99 (+26: each template validates with zero issues, simulates unsaturated at its scenario rate, has availability > 99%; examples copies byte-identical); e2e 13/13 (new: gallery → URL Shortener → simulate); mutation check (capacity cut → both guards fail); visual check of gallery + all six canvases. | Slice 3 — PNG/SVG export. |
| 2026-12-25 | M9 slice 3 — PNG/SVG export | Export button is now a menu: AAL JSON / PNG image / SVG image. Images frame every node (not the viewport) with padding, keep the on-screen overlay, PNG at 2× capped under the 16k canvas limit. `html-to-image` pinned to 1.11.11 (React Flow's recommended version) and lazy-loaded (11.7 kB separate chunk). Failures show a dismissible "Image export failed" banner. | web 104 (+5: frame math, pixel-ratio cap, file extensions); e2e 14/14 (new: PNG signature + size, SVG contains off-screen components, no error banner; JSON export via the menu); visual check of the exported PNG and the menu. | Slice 4 — stochastic mode. |
| 2026-12-25 | M9 slice 4 — stochastic mode (M9 complete) | Engine `simulateStochastic`: seeded DES, Poisson arrivals, capacity-preserving M/M/c stations, sampled fan-out, parallel sync / fire-and-forget async, bounded queues with drops, connection timeouts, time-windowed faults, p50/p95/p99, per-second series + queue depth, event budget with warnings. Result extends `SimulationResult`. UI: Analytical/Stochastic toggle, duration + seed, Web Worker run (cancellable, never stale), latency/throughput/error/queue charts with warm-up + fault-window shading, stochastic drill-down, timed-failure inputs, scenarios store seed/duration. `sideEffects: false` on both packages: worker 106 → 8.6 kB, main bundle −4 kB. | engine 57 (+17: agreement with analytical on M/M/1, determinism, capacity rounding, drops, timeouts, async off-path, sampled fan-out, outage window + recovery, degradation, unbounded growth, budget); web 105; e2e 16/16 (new: stochastic reproducibility; timed outage); 4 mutation checks caught; visual check. | **M10** — auto-layout. |
| 2026-12-25 | M10 slice 1 — auto-layout | New `@artimus/layout` package: `computeLayout` / `layoutDocument` with ELK layered (left→right, spline edges, zero padding, model-order aware), node sizes + origin options, deterministic, ignores dangling edges and self-loops. Editor **Auto-layout** button (canvas top-right) uses measured node sizes, applies ONE `batch` of `moveComponent` (single undo step), then fits the view. ELK lazy-loaded (1.45 MB / 445 kB gzip, on first click); chunk warning limit documented. `THIRD_PARTY_NOTICES.md` records elkjs (EPL-2.0 OR GPL-3.0). Layout tests added to `npm run verify`. | layout 6 (layering, no overlaps incl. disconnected, cycles/self-loops/dangling, sizes + origin, empty, template untouched + no overlaps); e2e 17/17 (new: auto-layout no overlaps + one-step undo). | Slice 2 — ingest CLI + compose. |
| 2026-12-25 | M10 slice 2 — ingest CLI + compose | New `packages/ingest` (`npm run ingest -- <dir> -o out.aal.json`): defensive read-only walk (no symlinks, skips deps/VCS/build dirs, 1 MB / 5k-file caps); data-driven image → name → generic rule table with confidence + evidence; compose detector (`yaml` with line numbers): services, replicas, published ports, list/map `depends_on`, env-value hostnames via service name / container_name / hostname / aliases (bare words only for host-like variable names — fixed a real `MYSQL_DATABASE=wordpress` false link), async to queues/streams; assembler applies one `applyCommand` batch + `checkAalDocument`, adds synthetic Users client + 100 rps baseline scenario, ELK layout; `metadata.source` + `metadata.ingest.key` provenance; env values never stored. 3 awesome-compose fixtures (CC0-1.0, pinned `2fee7d3`) + README. `docs/ingest/INGEST.md`. | ingest 24 (rules, hosts, detector edge cases, fixture acceptance: expected mapping + validates + simulates + provenance + no env values, determinism, walker safety, CLI end-to-end + usage error); mutation check (host guard → 3 failures); full verify + e2e 17/17. | Slice 3 — Kubernetes detector. |
| 2026-12-25 | M10 slice 3 — Kubernetes detector | Plain-YAML manifests (multi-doc + `List`): workloads → components (main container image / name rules; CronJob → scheduler, Job → worker), Services resolve DNS names (short, `.ns`, `.svc`, FQDN) to workloads by full label-selector match, LoadBalancer/NodePort + Ingress backends mark public, Ingress → load balancer, HPA minReplicas → replicas, env-value connections (async to queues/streams), unresolved hosts reported, Helm templates / Kustomize overlays reported and skipped. Load-generator name rule → `client`; a detected client becomes the scenario entry (no synthetic Users). Online Boutique fixture (Apache-2.0, pinned `097f332`) ingests to its published 12-service / 16-edge graph. | ingest 31 (+7: DNS resolution + typing + HPA + no secrets, Ingress, CronJob/Job/List + line numbers, non-k8s YAML ignored, Helm/Kustomize notes, multi-key selector; boutique acceptance); selector mutation caught after strengthening the test. | Slice 4 — Terraform detector. |
| 2026-12-26 | M10 slice 4 — Terraform detector | Small read-only HCL scanner (blocks incl. one-line `{}`, nested attribute paths, literals, references; skips strings, `#`/`//`/`/* */` comments, heredocs; never evaluates). Data-driven `RESOURCE_RULES` (AWS + common GCP/Azure, replicas attributes, public flag), `NON_RUNTIME_ATTRIBUTES` so config references (role, subnets, s3 code bucket, …) are not calls, `LINK_RULES` + alias resolution for glue (ALB listener → target group ← attachment → ASG, API GW integrations, event-source mappings, SNS subscriptions). Modules reported, infra-only resources counted, `internal` LBs not public, duplicate names suffixed with short type. HashiCorp `learn-terraform-aws-asg` fixture (MPL-2.0, pinned `e619fbb`) → Users → ALB → ASG. | ingest 39 (+8: HCL blocks/paths/literals/comments/heredocs, mapping + module/ignored notes, runtime vs config references, glue resolution, internal LB, catalogue types; ASG acceptance); 2 mutation checks caught. | Slice 5 — provenance merge on re-ingest. |
| 2026-12-26 | M10 slice 5 — re-ingest merge + provenance UI | `mergeIngest` / `--merge prev.aal.json`: match by provenance key (connections by endpoint keys), manual edits win (name, type, position, config, scenarios, hand-drawn components/connections), provenance refreshed, type conflicts recorded (`detectedType`), new detections placed right of the diagram, vanished → `metadata.ingest.stale` (never deleted), reappearing → revived, idempotent; one validated batch; summary via `diffDocuments`. New `INGEST_STALE` validation warning (aal-spec). Editor: Inspector **Ingested from** card (file:line, detector · confidence, evidence, assumed defaults, stale / type-conflict notes) on components and connections; **STALE** node tag. | aal-spec 69 (+1); ingest 42 (+3: full edit-cycle merge, type conflict, revive + idempotent); web 108 (+3 provenance); e2e 18/18 (new: real ingest → merge → import shows STALE + warning + provenance); 2 mutation checks caught. | Slice 6 — source-language recommendation + Phase 2 wrap-up. |
| 2026-12-26 | M10 slice 6 — source-language recommendation | Measured manifest gaps over all fixtures: 15 of 22 components (68%) fall back to generic `service`, 0 of 26 connections know their protocol, 4 edges exist only via `depends_on`; languages behind generic services: Go 4, Python 3, Node 3, Java/C#/PHP 1. `docs/ingest/SOURCE_LANGUAGE_RECOMMENDATION.md`: tree-sitter (WASM, parse-only), rules as data, source findings upgrade existing components; proto/OpenAPI first, then Python, then Go. Handoff docs point at the owner verification + `phase-2` → `main` merge. | Docs only; full verify + build + e2e re-run. | Owner: verify Phase 2, pick source language, merge `phase-2` → `main`. Then M11. |
| 2026-12-29 | Phase 2 scope correction | Owner spotted that source-code ingestion and end-to-end flows were missing. M10 reopened with slices 7–10; Phase 4 scope document merged from `main`; round-7 decisions recorded. | Docs only. | Slice 7 — code graph. |
| 2026-12-29 | Phase 2 plan agreed | Owner narrowed source reading to Python + Java, moved SpannerCG to Phase 4, added the click-an-API path view (slice 11), and asked for multi-repo projects to be tracked for later. Unscheduled features listed in §34.8. | Docs only. | Slice 7 — Python + Java reader. |
| 2026-12-29 | M10 slice 7 — Python + Java reader | `readCodebase(dir)` in `@artimus/ingest`: tree-sitter (WASM, parse-only, no AI) → imports, classes/functions, calls, annotations, typed/injected names, setting names, URLs, each with its line. Setting values and URL credentials are never kept. Coverage report: files read, languages not read yet, test/generated files left out, partly understood files, failures. File limit is now reported instead of silently cutting off. Not connected to `artimus ingest` output yet (slice 8). | ingest 56 (+14); on real repos (FastAPI RealWorld, Spring PetClinic Microservices, Online Boutique, Voting App) counts match a plain-text search for functions, classes, routes, imports, mappings; largest took about 0.2 s. | Slice 8 — services, APIs, data stores, queues, external calls. |
| 2026-12-29 | M10 slices 8–10 — components, connections, API paths | `artimus ingest` now reads Python and Java: services, APIs, databases, queues, gateways, outside systems, calls between services (with file and line), and the path of every API in `metadata.flows`. Built and merged together on `feat/code-components` because all three share one resolver. Duplicate descriptions of one system are combined; ingesting a repo with nothing readable now fails with the reason. Re-ingest refreshes API paths. | ingest 73 (+17), aal-spec 72 (+3); five deliberate breakages each caught; checked by hand on eight public repos. | Slice 11 — API path view. |
| 2026-12-29 | M10 slice 11 — API path view | **APIs** panel in the editor (searchable, grouped by entry service). Selecting an API enlarges the components on its path, highlights their connections, dims everything else, brings the path into view, and lists steps with file:line and what could not be followed. Esc or empty canvas resets. Derived view only; the document is untouched. Canvas zooms out further for large diagrams. | web 112 (+4), e2e 19 (+1); screenshots reviewed on the shop fixture and PiggyMetrics. | Slice 12 — acceptance on real repositories. |
| 2026-12-29 | M10 slice 12 — real-repository acceptance (M10 built) | `npm run accept -w @artimus/ingest` compares the output with lists written by reading two pinned public repositories. FastAPI full-stack template: 23/23 APIs, 2/2 connections. Spring PetClinic Microservices: 16/16 APIs, 10/10 connections. The six checked paths are correct; both validate and simulate. The first run found one wrong API path (`pets/visits` mistaken for a media type), now fixed and tested. Owner test list added to the testing guide. | ingest 74 (+1); acceptance not in CI (needs the repositories). | Owner tests, ticks the boxes, merges `phase-2` → `main`. |
| 2026-12-29 | M10 — fixes from the owner's first own repository | Addresses in `User-Agent` text are no longer drawn as systems; Perplexity and Ollama recognised; packages without a rule are listed by the CLI; connections no API or job leads to are marked `unused?` (CLI, canvas, Inspector). Seven public repositories unchanged apart from the new report lines. | Unit, e2e, and acceptance checks pass. | Owner tests. |
| 2026-12-29 | M10 / Phase 2 verified | Owner tested the branch, including one of their own repositories, and confirmed it works. §37 ticked. M8 slices 4–7 and M9 still await owner confirmation. | Owner test. | Owner merges `phase-2` → `main`. |
| 2026-12-29 | M8 and M9 verified | Owner tested the remaining M8 slices (4–7) and all of M9 and confirmed they work. §35 and §36 ticked. | Owner test. | Owner merges `phase-2` → `main`. |
| 2026-12-29 | Phase 2 merged to `main`; M11 started | Owner asked for the merge; `main` at `7477fac`, CI green. Round-8 decisions recorded in §38, plus an owner request: scheduled jobs and background loops with timing on the diagram. | Docs only. | M11 slice 1 — scheduled jobs. |
| 2026-12-29 | M11 slice 1 — scheduled jobs (built) | `artimus ingest` finds scheduled jobs and background loops in Python, Java, CronJobs, and EventBridge, with their timing in plain words; shown as a timers component, in the APIs panel with their path, and in the Inspector. New sample `fixtures/code/jobs`. | 37 new tests, 1 e2e; checked against six public repositories, which led to four rule fixes. | M11 slice 2 — retries, timeouts, breakers. |
| 2026-12-29 | M11 slice 2 — resilience (built) | AAL 1.2. Retries with backoff, circuit breakers, and optional dependencies in stochastic mode; steady-state retry load with warnings in analytical mode; Inspector settings; Simulate panel shows retries, breaker openings, and failing connections in one scroll area. Demo: `examples/retry-storm.aal.json`. | 16 engine tests, 9 AAL tests, 2 e2e; results of designs without these settings are byte-identical to before. | M11 slice 3 — cost model. |
| 2026-12-29 | M11 slice 3 — cost (built) | `estimateCost`: instances or requests x rounded AWS US East list prices, override per component, cost card in Simulate. Assumption to confirm with the owner: the simulated rate is the peak and the monthly average is a third of it. | Unit + e2e tests; hand-checked. | Slice 4. |
| 2026-12-29 | M11 slice 4 — challenge mode (built) | Six challenges, grader with fixed seeds, sample solutions. Overloaded stochastic runs about 15x faster (constant-time queue, identical results). | All sample solutions pass, Client → Service → Database fails all six. | Slice 5. |
| 2026-12-30 | M11 slice 5 — share links (built) | Read-only links with the design in the URL fragment, redacted by an allowlist; Save a copy. **Ingest leak fixed:** for Celery tasks, stores, and outside systems the reader's internal record was written to `metadata.source`, for Celery tasks including text literals from the source file. Present since M10, so also on `main` until this merges. | Planted-secret test fails on the old code and passes now. | Owner tests M11 (`docs/TESTING_GUIDE.md`), then decides on the merge. |
| 2026-12-30 | M11 verified | Owner tested `milestone-11` and confirmed it works. §38 ticked; merge to `main` requested. | Owner test. | M12 (§39). |
| 2026-12-30 | Job details (built, owner request) | **Jobs** list next to APIs: timing, a one-line summary, purpose, path, and the query of each database step (values masked). Queries show for APIs too; share links leave them out by default. Branch `feat/job-details`. | Unit + e2e. | Owner test. |
| 2026-12-30 | Job details verified | Owner tested `feat/job-details` and asked for the merge to `main`. | Owner test. | Sample multi-repo shop, one project per repo. |
| 2026-12-30 | Multi-repo sample (built, owner request) | Sample shop of six service repositories over Kafka, kept outside this repo as test data for §34.8. Ingest reads all topics of a consumer, asyncpg pools, and MongoDB collections. Import several files into the open project. APIs and Jobs hidden for hand-drawn designs. | Shop run in Docker; unit + e2e. | Owner test. |
| 2026-12-30 | Project view (built, owner request) | All services of a project in one derived picture: Kafka topics, API calls, paths across services, selected services only, neighbours inside a service, links by hand for what does not match, update or keep both on re-import, and the retail shop as a one-click sample. | Unit and browser tests on the retail shop. | Owner test, then merge `feat/multi-repo-sample`. |
| 2026-12-30 | Project view verified | Owner tested `feat/multi-repo-sample` and asked for the merge to `main`. | Owner test. | README and AAL guide for new users. |
| 2026-12-30 | Roadmap order changed (owner) | HLD→LLD zoom (M13, §40) comes before AI (M12, §39). Plan and slices proposed in §40; roadmap pages updated. | Docs only. Existing reader measured on 12 Python/Java projects (§40). | Owner answers the M13 design questions. |
| 2026-12-30 | M13 built (branch `milestone-13`) | Code map in `ingest`; service, class, and method levels; calls in order across services; VS Code links. Sample files ingested again. | Unit and browser tests; looked at on the sample shop and piggymetrics. | Owner test (`docs/TESTING_GUIDE.md`, M13). |
| 2026-12-30 | M13 verified | Owner tested `milestone-13`, including the camera move between levels, and asked for the merge to `main`. | Owner test. | M12 (AI), when the owner says so. |

  --------------------------------------------------------------------------
  Date           Milestone /    What changed   Tests /        Next step
                 task                          evidence       
  -------------- -------------- -------------- -------------- --------------
  YYYY-MM-DD     Repository                                   
                 audit                                        

  YYYY-MM-DD     AAL v1                                       

  YYYY-MM-DD     Backend                                      
                 foundation                                   

  YYYY-MM-DD     Visual editor                                

  YYYY-MM-DD     Simulation                                   
                 engine                                       

  YYYY-MM-DD     Failure                                      
                 simulation                                   

  YYYY-MM-DD     Public demo                                  
  --------------------------------------------------------------------------

------------------------------------------------------------------------

# PART L --- FUTURE SCOPE BACKLOG

## 34. Future scope (post-Phase 1)

> Added 2026-12-23 so these ideas are tracked, not skipped. Labels follow §27:
> **P1** = valuable enhancement, **P2** = later phase. Persona tag: **[L]** learners /
> interview candidates (primary), **[E]** working engineers / architects.
> Nothing here is approved for implementation until it is scheduled into a
> milestone; ordering is decided in grilling rounds and recorded in PART H.

### 34.1 Foundations (pre-Phase 2 / 3 seams)

-   [x] P1 — Remove legacy pre-AAL code (spike, tldraw, zustand, old canvas/store/parser).
-   [ ] P1 — **Command interface:** `applyCommand(doc, op) → { doc, issues }`; re-point the editor at it.
-   [ ] P1 — **AAL diff:** `diffDocuments(a, b)` → structured change set; visual compare of versions.
-   [ ] P1 — **Explanation interface:** metric definitions, assumptions, and per-component evidence as queryable data.
-   [ ] P2 — Backend slice behind `ArtimusRepository` (needed for share links / AI keys).
-   [ ] P1 — Code-split the editor from the dashboard (perf baseline).

### 34.2 Simulation depth

-   [ ] P1 [L][E] — **Stochastic / time-stepped mode** (seeded): p50/p95/p99 latency, drop/error rate, queue depth over time, time-series charts.
-   [ ] P1 [L][E] — **Temporal fault recovery** ("recover after N seconds") on the time-stepped mode.
-   [ ] P1 [L] — **Retries, timeouts, circuit breakers** modelled: retry storms, cascading failure, breaker trips.
-   [ ] P1 [L][E] — **Cost model:** $/month per component and total; cost vs latency vs availability trade-offs.
-   [ ] P1 [L] — **Availability math:** composite SLO / nines from redundancy & replicas; automatic **single-point-of-failure detection**.
-   [ ] P2 [L][E] — **Traffic shapes:** spikes, diurnal curves, read/write mix, cache hit ratio.
-   [ ] P2 [E] — **Autoscaling policies** (scale-out thresholds, warm-up lag).
-   [ ] P2 [E] — Multi-region latency & replication lag modelling.
-   [ ] P2 [E] — Catalogue capacity/latency accuracy pass from vendor docs.

### 34.3 Learning & interview prep (primary persona)

-   [ ] P1 [L] — **Challenge mode:** prompt + constraints (e.g. "URL shortener, 50K RPS, p99 < 100 ms, < $2K/mo"), auto-graded by the simulator.
-   [ ] P1 [L] — **Template library:** the six PRD example systems (e-commerce, URL shortener, social feed, ride-hailing, video streaming, order management).
-   [ ] P1 [L] — **Back-of-envelope calculator** linked to the live model (QPS, storage, bandwidth).
-   [ ] P2 [L] — Guided walkthroughs / explainers per component and pattern (caching, sharding, queues).

### 34.4 Editor

-   [ ] P1 [L][E] — **Groups / boundaries** (AZ, region, VPC) rendered as canvas containers.
-   [ ] P1 [L][E] — **Auto-layout** (e.g. ELK).
-   [ ] P2 [E] — **C4-style zoom levels** (context → container → component).
-   [ ] P2 [L][E] — **Side-by-side AAL text view** (edit JSON, canvas updates through validation).
-   [ ] P2 [L][E] — **⌘K command palette** for keyboard-first editing.
-   [ ] P2 [E] — **Architecture decision records (ADRs)** attached to components/connections.

### 34.5 Sharing & interop

-   [ ] P1 [L] — **Export PNG/SVG** of the canvas (with simulation overlay option).
-   [ ] P1 [L] — **Read-only share links** (needs backend or URL-encoded AAL).
-   [ ] P2 [L][E] — **Mermaid / C4 / Structurizr** import & export.
-   [ ] P2 — YAML import/export (after JSON is stable, per PRD).

### 34.6 Phase 2 — Codebase intelligence

-   [ ] P2 [E] — **Infra-manifest ingestion first:** `docker-compose`, Kubernetes manifests, Terraform → AAL (deterministic, high signal).
-   [ ] P2 [E] — Source-code ingestion (one language first): imports, calls, configs → components & dependencies.
-   [ ] P2 [E] — End-to-end flow detection across services.
-   [ ] P2 [E] — **OpenTelemetry trace import** to calibrate simulation latencies/capacities with real data.

### 34.7 Phase 3 — AI-assisted architecture engineering

-   [ ] P2 [L][E] — **Copilot that emits AAL commands only** (tool calling with schema → `applyCommand` → validation).
-   [ ] P2 [L][E] — Generate an architecture from a description.
-   [ ] P2 [L][E] — **Design-review agent:** SPOFs, bottlenecks, anti-patterns, with evidence from simulation.
-   [ ] P2 [L] — Explain simulation results in plain language ("why is this DB overloaded?").
-   [ ] P2 [L][E] — Improve / compare: AI proposes changes, Artimus runs comparable simulations.
-   [ ] P2 [L] — AI interviewer that grades a challenge-mode design.
-   [ ] P2 — **Eval suites** + tracing/observability for every AI workflow (cohort §25).

### 34.8 Not scheduled in any phase (tracked 2026-12-29)

> The complete list of features that no milestone or phase covers yet. Move an
> item into a milestone when it is scheduled.

**Codebase**
-   [x] **Multi-repo projects:** group several repositories (one per service) into one project and trace paths across them. Built and verified by the owner 2026-12-30. Later: splitting a hand-drawn design into services, and simulating a whole project.
-   [ ] Source languages beyond Python and Java.
-   [ ] Helm and Kustomize sources.
-   [ ] OpenTelemetry trace import (real latency and traffic).

**Simulation**
-   [ ] Traffic shapes: spikes, daily curves, read/write mix, cache hit ratio.
-   [ ] Autoscaling policies.
-   [ ] Multi-region latency and replication lag.
-   [ ] Catalogue capacity/latency accuracy pass.

**Learning**
-   [ ] Back-of-envelope calculator linked to the model.
-   [ ] Guided walkthroughs of components and patterns.
-   [ ] AI interviewer that grades a design (needs Phase 3).

**Editor**
-   [ ] Groups / boundaries on the canvas (region, zone, VPC).
-   [ ] Side-by-side AAL text view.
-   [ ] ⌘K command palette.
-   [ ] Architecture decision records on components.

**Sharing and storage**
-   [ ] Mermaid / C4 / Structurizr import and export.
-   [ ] YAML import/export.
-   [ ] Accounts and cloud sync (Postgres behind `ArtimusRepository`).

------------------------------------------------------------------------

# PART M --- POST-PHASE-1 ROADMAP (M8–M13)

> Decided in grilling rounds 1–5 (2026-12-23; see PART H). Each milestone starts
> with a short design grilling, then ships as owner-verified slices on branches
> merged `--no-ff` to `main`. Only the owner ticks boxes. Backlog detail: PART L §34.

## 35. Milestone 8 --- Foundations

-   [x] Slice 1 `chore/remove-legacy`: delete unreachable pre-AAL tree (`App.tsx`, `canvas/`, `components/`, `store/`, `parser/`, `models/`, `types/`, `renderer/`, `canvas-adapter/`, `spike/`, `persistence-demo/`, `spike.html`, `persistence.html`) and `tldraw`/`zustand` deps.
-   [x] Slice 2 `ci/github-actions`: verify + build on push/PR.
-   [x] Slice 3 `test/e2e-smoke`: Playwright — load sample, add + connect, simulate, inject fault, export/import.
-   [x] Slice 4 `feat/aal-commands`: `applyCommand` + `batch` in `@artimus/aal-spec`; `EditorApp` re-pointed; no inline `docRef` mutations remain.
-   [x] Slice 5 `feat/aal-diff`: `diffDocuments` + version-compare UI in the snapshots panel.
-   [x] Slice 6 `feat/sim-explanations`: per-component evidence + metric-definitions registry; UI tooltips.
-   [x] Slice 7 `perf/code-split`: lazy-load the editor; main chunk below the 500 kB warning.

**Acceptance:** all editor mutations flow through `applyCommand`; invalid commands leave the doc unchanged; diff + evidence are covered by unit tests; CI green on `main`; build has no chunk-size warning.

## 36. Milestone 9 --- Learner I

-   [x] Template library (six PRD systems), loadable from the dashboard.
-   [x] Export canvas to PNG/SVG (optional simulation overlay).
-   [x] Stochastic / time-stepped simulation mode (seeded) alongside analytical: percentiles, drop rate, queue depth, time-series charts, temporal fault recovery. AAL 1.1 for new optional fields.
-   [x] Availability math (composite SLO / nines) + SPOF detection.

**Acceptance:** same seed → identical stochastic results; analytical ≈ stochastic on uncongested graphs (tolerance test); every template validates and simulates.

## 37. Milestone 10 --- Phase 2: Codebase intelligence (ingestion)

-   [x] `layoutDocument(doc)` (ELK) + editor "Auto-layout" button.
-   [x] `packages/ingest` CLI: `artimus ingest <dir> -o <file>` through `applyCommand` + validation; never executes repo code.
-   [x] docker-compose detector + data-driven image→catalogue rule table; connections from `depends_on` + env URLs.
-   [x] Kubernetes manifests detector.
-   [x] Terraform detector.
-   [x] Provenance `metadata.source` on every ingested entity; re-ingest merge via `diffDocuments`.
-   [x] Pinned, trimmed fixtures with source/license README.
-   [x] ~~Decide source-code ingestion language~~ — owner decision 2026-12-29: **Python and Java first**; other languages later (see PART H round 7).

**Scope correction (2026-12-29).** Slices 1–6 covered infrastructure manifests only and were wrongly reported as "Phase 2 complete". The goal (PART A §1) is to ingest a *codebase* and map components, dependencies, and end-to-end flows. Remaining slices:

-   [x] Slice 7 `feat/code-graph`: source reader for **Python and Java** (parse-only, no AI) → files, symbols, imports, calls, annotations; every fact with file + line.
-   [x] Slice 8 `feat/code-components`: services, APIs, databases, caches, queues, and external calls found in the code, with or without manifests.
-   [x] Slice 9 `feat/code-connections`: connections from real calls in the code, combined with manifest detections (types, protocol, sync/async).
-   [x] Slice 10 `feat/code-flows`: trace each API from start to finish across the services in the repository.
-   [x] Slice 11 `feat/api-path-view`: API list in the editor. Selecting an API enlarges the components on its path slightly, highlights their connections, and dims everything else; clicking empty canvas or Esc resets.
-   [x] Slice 12 `test/real-repos`: acceptance on a real FastAPI app and Spring PetClinic Microservices; accuracy recorded; owner test list.

**Acceptance:** each fixture renders, validates with no errors, and simulates; re-ingest preserves manual edits; **real Python and Java repositories, ingested from source, yield their services, dependencies, and end-to-end API paths.**

## 38. Milestone 11 --- Learner II

> Decided in grilling round 8 (2026-12-29). Work lands on `milestone-11`; the owner
> tests everything at the end and decides on the merge. File format: AAL 1.2
> (optional fields only; older files open unchanged).

**Decisions**
- **Retries:** `retries` = extra tries after a timeout, drop, or outage, on synchronous connections only. The timeout applies per try; abandoned work keeps running. Wait before a retry doubles each time with jitter (`retryBackoffMs`, default 100).
- **Circuit breaker:** off by default, per connection. Opens at 50% failures over 5 s (at least 20 calls), rejects for 5 s, then one test call. All editable.
- **Optional dependency:** `optional` on a connection: when it fails, the caller carries on.
- **Analytical mode:** steady-state estimate of retry load, with a warning when retries cause the overload. Storms and recovery only in stochastic mode.
- **Cost:** instances = max(replicas, capacity / one instance's capacity) x monthly price; serverless, CDN, and object storage by requests. Built-in table of rounded AWS US East list prices with sources and date; price can be overridden per component. Storage size and data transfer not included.
- **Challenges:** six, one per template system, starting from a Client only. Graded on p99, error rate, availability, and cost with 3 fixed seeds, worst result counts. Latency, availability, and prices locked; cache hit rate at most 90%; key parts must be reached by requests.
- **Share links:** compressed document in the URL fragment, read-only view with simulation and Save a copy; code locations removed by default.
- **Scheduled jobs (owner request):** background loops and scheduled jobs found in code and manifests appear on the diagram with their timing.

**Slices**
-   [x] Slice 1 `feat/scheduled-jobs`: scheduled jobs and background loops with their timing, on the diagram and in the APIs panel.
-   [x] Slice 2 `feat/resilience`: retries, timeouts, circuit breakers, optional dependencies in both simulation modes (retry storms, cascades).
-   [x] Slice 3 `feat/cost-model`: $/month per component + total.
-   [x] Slice 4 `feat/challenge-mode`: constraints graded on p99, errors, availability, cost.
-   [x] Slice 5 `feat/share-links`: read-only share links (compressed AAL in URL fragment).

## 39. Milestone 12 --- Phase 3: AI-assisted architecture engineering

> Moved after M13 (§40) by the owner on 2026-12-30. Do not start without the owner's word.

-   [ ] `services/api` FastAPI (Docker): Claude via Anthropic Python SDK behind `LlmClient`; BYOK proxy, no key storage.
-   [ ] Pydantic models generated from `AAL_JSON_SCHEMA.json`; CI drift check + pytest.
-   [ ] Client-executed tool loop: `applyCommand`, validate, simulate, diff; proposals shown as diffs for user approval.
-   [ ] Workflows (order decided at milestone start): generate, add/modify, explain results, design review, compare/improve.
-   [ ] Eval suites (headless Node CLI over TS packages) + tracing (latency, tokens, tool calls).
-   [ ] App remains fully usable with AI off.

## 40. Milestone 13 --- Phase 4: HLD→LLD zoom

> **Decided 2026-12-30** (PART H). Complete, owner verified 2026-12-30.
> Full scope: `PHASE_4_DEEP_CODE_INTELLIGENCE_AND_LLD_SCOPE.md`.

**Goal:** from the project view, go into a service, then a class, then a method, and back,
without losing your place. For designs made from Python and Java code. No AI.

**What exists:** `ingest` already finds classes, functions, and calls, and follows calls between
files, but drops them once the diagram is built. The project view and API/job paths exist.

**What is missing:** saving that code map, method signatures, interface vs class, a class's role
(controller, service, repository), and every view below the service level.

**Data flow:** source → `ingest` (parse only) → versioned code map in the `.aal.json` → validated on
import → service, class, and sequence views.

**Measured with the existing reader (12 projects):** 4–72 files each, under 100 ms to read; a class,
method, and call map is at most 66 KB (5 KB compressed). Calls with several possible targets are few:
21 in one of the two larger Java projects, 1 in the other.

**SpannerCG (checked 2026-12-30, v0.1.19):** MIT; reads Python and Java; needs Cloud Spanner or a
local Spanner Omni container (Docker, about 4 GB of memory per CPU). Decided: Artimus's own
reader now; SpannerCG stays a possible later source behind the same code map.

**Slices** (all on `milestone-13`)
-   [x] Slice 1 `feat/code-map`: `ingest` saves classes, methods, signatures, calls, and file/line. *Accept:* no source text or secrets in the output (test with a planted secret); older files still open; share links leave the map out.
-   [x] Slice 2 `feat/service-zoom`: zoom from a service into its entry points, business logic, and data access, with breadcrumbs and Back. *Accept:* going back restores position and selection; works from the keyboard.
-   [x] Slice 3 `feat/class-view`: a class with its methods, what it extends or implements, callers and callees. *Accept:* several possible targets are shown as "one of"; every item has its file and line.
-   [x] Slice 4 `feat/sequence-view`: sequence diagram for an API or job, down to methods and across services. *Accept:* labelled as read from code, not observed at runtime; gaps are shown.

**Not in M13:** AI questions, change impact, drift between design and code, LLD for hand-drawn
designs, more languages, SpannerCG.

**Risks:** static reading misses calls made through reflection or dynamic code; large services need
filters to stay readable; existing diagrams must be ingested again to get a code map.

------------------------------------------------------------------------

## Final instruction

Build Artimus as a coherent engineering product, not as disconnected
features.

Priority order:

1.  Correct domain model.
2.  Stable AAL specification.
3.  Reliable architecture editing.
4.  Explainable deterministic simulation.
5.  Useful visual experience.
6.  Clean future AI integration boundaries.

**Start by auditing the existing repository. Do not start by generating
the entire application.**
