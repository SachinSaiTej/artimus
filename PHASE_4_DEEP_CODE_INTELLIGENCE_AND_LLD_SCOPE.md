# Artimus — Phase 4 Expansion Plan
## Phase 4: Deep Code Intelligence, HLD-to-LLD Exploration & Architecture Intelligence

**Status:** First part (M13) done, owner verified 2026-12-30: code map, zoom into services, classes, and methods, and sequence diagrams. What was built and decided: `ARTIMUS_MASTER_CHECKLIST.md` §40 and PART H. Still open: change impact, design-vs-code drift, AI questions. The boxes below are the longer-term scope and have not been ticked one by one.  
**Purpose:** Preserve the decisions and requirements discussed for Artimus Phase 4 in an ADHD-friendly, checkbox-based plan that future AI coding agents can follow.  
**Audience:** Project owner, contributors, Claude Code, Codex, Cursor, and other AI development agents.

---

# 1. Instructions for AI coding agents — read before doing anything

This is a scope document. Build only the slices the owner has approved in `ARTIMUS_MASTER_CHECKLIST.md` §40.

## 1.1 Understand the existing project first

- [ ] Read `ARTIMUS_MASTER_CHECKLIST.md` and `ARTIMUS_ALL_IN_ONE_MASTER.md` completely.
- [ ] Read the current PRD, technical design, architecture decisions, implementation notes, and relevant documentation.
- [ ] Inspect the actual repository and current implementation. Do not assume older documents describe the current code accurately.
- [ ] Identify the status of Phases 1, 2, and 3 and the capabilities already implemented.
- [ ] Identify the current architecture model/AAL, repository-ingestion pipeline, AI integration, visualization layer, persistence model, and simulation engine.
- [ ] Map the requirements in this document to existing code and identify gaps, overlaps, and conflicts.
- [ ] Before implementation, present a current-state summary, gap analysis, proposed design, risks, and milestone plan.

## 1.2 Respect the phase boundary

- [ ] Phase 4 comes before Phase 3 (owner, 2026-12-30). Do not add AI to it.
- [ ] Do not change or destabilize completed Phase 1–2 functionality to prepare for speculative future features.
- [ ] Preserve simple extension points only when they are genuinely useful; avoid premature abstraction.
- [ ] Reassess this document against the real codebase and update the scope before implementation.
- [ ] Wait for the project owner's approval of the Phase 4 plan before making major changes.

## 1.3 Engineering rules

- [ ] Work in small, independently testable milestones.
- [ ] Before each milestone, explain the objective, affected modules/files, data changes, risks, and tests.
- [ ] Follow existing project conventions and reuse existing components where sensible.
- [ ] Do not introduce databases, frameworks, services, or dependencies without explaining the trade-offs.
- [ ] Do not invent services, APIs, classes, methods, relationships, infrastructure, or runtime behavior.
- [ ] Keep source-derived facts, inferred relationships, user-authored design decisions, and AI suggestions distinguishable.
- [ ] Link generated architecture elements to source evidence wherever possible.
- [ ] Do not modify the imported repository just to analyze it.
- [ ] Do not run destructive commands, change production resources, push commits, or modify external systems without explicit approval.
- [ ] Add tests and update documentation for each milestone.
- [ ] Mark a checkbox complete only after the feature is implemented, tested, and verified.

## 1.4 Privacy and security rules

- [ ] Prefer local-first repository analysis, especially for private or company-owned repositories.
- [ ] Never upload source code, snippets, secrets, repository metadata, or graph data to an external service unless the user explicitly enables an approved integration.
- [ ] Do not assume local indexing makes cloud AI inference private. Any code context sent to a hosted model leaves the machine.
- [ ] Make data destinations clear before enabling cloud-backed features.
- [ ] Respect `.gitignore` and provide additional Artimus exclusion rules.
- [ ] Exclude credentials, tokens, private keys, environment files, generated files, build outputs, and configured sensitive paths.
- [ ] Store indexes and caches in an explicit, documented local location.
- [ ] Provide controls to pause, cancel, clear, and rebuild indexing.
- [ ] Never silently fall back from local analysis to a cloud provider.

## 1.5 Required AI response before Phase 4 implementation

Before coding, the AI agent must deliver:

1. Current-state summary of Artimus.
2. Gap analysis against this document.
3. Proposed component architecture and data flow.
4. SpannerCG suitability assessment and alternatives.
5. Privacy and deployment assessment.
6. Small milestone plan with acceptance criteria.
7. Risks, unknowns, and decisions requiring owner approval.

**Do not start implementation until the project owner approves this plan.**

---

# 2. Product direction

## 2.1 What Artimus should become

Artimus should connect requirements, High-Level Design (HLD), Low-Level Design (LLD), actual source code, execution-flow information where available, architecture analysis, and simulation.

**Positioning direction:**

> Artimus is the intelligence layer between software architecture and actual code. It helps engineers understand existing systems, explore architecture at different levels of abstraction, and design better systems.

The central promise is that an engineer can open a repository, understand its structure, move from the whole-system view into individual services and their internal design, investigate dependencies and execution paths, and use that understanding to make better architecture decisions.

## 2.2 Product principles

- [ ] Useful before impressive: solve real engineering investigation problems before polishing visual effects.
- [ ] Evidence-backed: trace entities and relationships to source files, symbols, configuration, runtime traces, or explicit design input.
- [ ] Progressive disclosure: show the right level of detail instead of one enormous diagram.
- [ ] Local-first: enable private repository analysis without source-code uploads.
- [ ] Provider-independent: Artimus owns its architecture model and can use multiple analysis providers.
- [ ] Honest about uncertainty: distinguish confirmed facts, inferred relationships, and unknown information.
- [ ] Incremental: update changed parts rather than reprocessing everything unnecessarily.
- [ ] Human-controlled: users can inspect, correct, annotate, and override generated architecture.

---

# 3. Roadmap placement

Phases 1 and 2 are done. Phase 4 comes next, then Phase 3 (AI).

## Phase 1 — Architecture Builder
Preserve the existing scope and implementation plan: visual architecture authoring, the Architecture Abstraction Language (AAL)/architecture model, component relationships, and simulation foundations.

## Phase 2 — Existing Codebase Intelligence
Preserve the existing scope and implementation plan: repository ingestion, component discovery, dependency mapping, and understanding an existing application's structure.

## Phase 3 — AI Architecture Engineering
Preserve the existing scope and implementation plan: AI-assisted architecture generation, analysis, recommendations, and improvement for new and existing systems.

**Phase 3 comes after Phase 4 (owner, 2026-12-30).**

## Phase 4 — Deep Code Intelligence & HLD-to-LLD Exploration

- [ ] Deep repository/code intelligence.
- [ ] SpannerCG integration as one possible analysis provider.
- [ ] Automatic HLD-to-LLD exploration.
- [ ] Nested, semantic architecture zoom.
- [ ] Class, method, dependency, and call-graph exploration.
- [ ] Sequence diagrams and execution-flow visualization.
- [ ] Change-impact analysis.
- [ ] Architecture-to-code traceability.
- [ ] Local-first, zero-configuration user experience.
- [ ] Foundation for future architecture/code synchronization.

---

# 4. Phase 4 functional scope

## 4.1 Code Intelligence Engine

**Goal:** Convert repository evidence into a structured understanding of the codebase.

- [ ] Detect repository type and project structure.
- [ ] Detect languages, frameworks, build systems, and module boundaries where possible.
- [ ] Discover files, packages, modules, classes, interfaces, functions, and methods.
- [ ] Extract imports, references, inheritance, implementations, and call relationships where supported.
- [ ] Discover API routes and handlers where supported.
- [ ] Identify database entities, repositories, queries, and access patterns where supported.
- [ ] Identify messaging producers, consumers, and event relationships where supported.
- [ ] Identify external integrations from code and configuration when evidence exists.
- [ ] Record source locations and provenance for discovered entities and relationships.
- [ ] Record confidence/evidence type for inferred relationships.
- [ ] Support incremental re-indexing and full re-indexing.
- [ ] Show indexing status, warnings, unsupported files, and analysis coverage.

**Accuracy rule:** Static analysis cannot always establish runtime behavior. Never present an inferred relationship as a confirmed runtime fact.

## 4.2 SpannerCG integration

**Goal:** Evaluate and use SpannerCG as a code-graph provider if it proves suitable during Phase 4 discovery.

- [ ] Re-evaluate current SpannerCG capabilities, supported languages, maturity, licensing, resource requirements, and platform compatibility at implementation time.
- [ ] Verify its official local deployment instructions rather than relying on old commands or assumptions.
- [ ] Evaluate Spanner Omni and other supported local storage/deployment options.
- [ ] Determine which SpannerCG outputs can be reliably mapped into Artimus's internal architecture model.
- [ ] Build a provider adapter; do not couple the product directly to SpannerCG schemas or identifiers.
- [ ] Define graceful behavior when SpannerCG is unavailable or cannot analyze a repository.
- [ ] Evaluate AST, compiler, language-server, and static-analysis alternatives.
- [ ] Do not make SpannerCG a mandatory user-facing dependency if a simpler bundled or embedded approach provides the required experience.

**Non-goal:** Artimus must not become a thin UI wrapper around SpannerCG. Artimus owns its architecture model, visualization, simulation, and user experience.

## 4.3 Zero-configuration experience

**Goal:** Users should not need to manually install or configure SpannerCG, a graph database, Docker, or MCP.

Desired user journey:

1. User opens Artimus.
2. User selects a local repository or approved repository source.
3. Artimus detects the required analysis capabilities.
4. Artimus provisions or starts the required local runtime where supported.
5. Artimus indexes the repository and shows progress.
6. Artimus generates architecture views.
7. Artimus updates the index when relevant files change.

- [ ] Provide a simple **Import Repository** flow.
- [ ] Detect supported operating system and machine capabilities.
- [ ] Check whether the analysis runtime is already available.
- [ ] Provision/manage dependencies automatically where technically and legally permitted.
- [ ] Avoid requiring users to manually install Docker, SpannerCG CLI, or configure MCP.
- [ ] Show progress, errors, resource usage, and recovery actions.
- [ ] Support cancellation and retry.
- [ ] Provide a fallback analysis mode if the preferred provider cannot start.
- [ ] Document unavoidable first-time permissions or runtime installation honestly.
- [ ] Do not claim zero-setup if hidden manual steps remain.

**Architecture caveat:** A browser-only application cannot freely inspect arbitrary local folders or run local binaries. A local companion service, desktop runtime, or equivalent approved mechanism may be required. Choose based on Artimus's actual deployment architecture.

## 4.4 Progressive HLD-to-LLD exploration

**Goal:** Let users move from a whole-system view into increasingly detailed views without losing their place.

### Level 1 — System HLD
- [ ] Show the overall system and its major services/components.
- [ ] Show external systems, databases, queues, and important integrations when discovered.
- [ ] Show major communication relationships.
- [ ] Allow a user to select a service/component to explore.

### Level 2 — Service LLD
- [ ] Reveal the selected service's internal modules and layers.
- [ ] Show controllers/handlers, business services, repositories, and integrations where applicable.
- [ ] Show internal dependencies and important data flows.
- [ ] Link items to supporting source files.

### Level 3 — Class and method design
- [ ] Show classes, interfaces, methods, inheritance, implementations, and relevant references.
- [ ] Show callers and callees where the provider can establish them.
- [ ] Allow inspection of signatures and source locations.
- [ ] Avoid showing every symbol by default; provide filters and progressive detail.

### Level 4 — Execution and interaction
- [ ] Generate sequence diagrams for selected flows where enough evidence exists.
- [ ] Show method-to-method and service-to-service interactions.
- [ ] Show data-flow steps and external calls where supported.
- [ ] Distinguish statically inferred flows from observed runtime traces.
- [ ] Let users inspect the evidence behind each step.

## 4.5 Ant-Man-style semantic zoom

**Goal:** Make exploration feel like zooming into a component, not navigating to a disconnected page.

- [ ] Clicking a service transitions into its internal architecture.
- [ ] The selected service becomes the visual context for the next level.
- [ ] Preserve spatial context and navigation position.
- [ ] Use smooth zoom/transition animations, without making animation essential to usability.
- [ ] Provide breadcrumbs, e.g. `System > Order Service > OrderController > createOrder()`.
- [ ] Provide Back/Zoom Out navigation.
- [ ] Allow jumping directly to a breadcrumb level.
- [ ] Preserve selected nodes, filters, and useful viewport state when moving back.
- [ ] Support keyboard navigation and accessible alternatives to animation.
- [ ] Model nested visual scopes over a graph, not a strict tree.

**Important:** A service, class, or component may be referenced by multiple parts of the system. Do not duplicate or corrupt entity identity just to fit a tree layout. Use nested scopes with cross-scope graph relationships.

## 4.6 Artimus Architecture Intermediate Representation (IR)

**Goal:** Artimus owns a stable, provider-independent architecture representation.

- [ ] Define and version an Artimus Architecture IR.
- [ ] Model entities such as systems, services, modules, components, packages, classes, interfaces, methods, APIs, databases, queues, and external systems.
- [ ] Model relationships such as contains, calls, imports, implements, extends, reads, writes, publishes, subscribes, invokes, and communicates-with where evidence supports them.
- [ ] Give entities stable identities within a repository/version context.
- [ ] Store provenance: repository, revision, file path, symbol, line/range when available, and provider.
- [ ] Store confidence and evidence type for inferred relationships.
- [ ] Support nested visual scopes without requiring the underlying graph to be a tree.
- [ ] Version the IR schema and define migration rules.
- [ ] Keep raw provider output separate from the normalized Artimus model.
- [ ] Allow manual annotations and user corrections without overwriting source-derived facts.

## 4.7 Architecture diagrams and views

- [ ] Generate a system HLD from the normalized architecture model.
- [ ] Generate service-level LLD views.
- [ ] Generate class and dependency views.
- [ ] Generate sequence diagrams when evidence supports the flow.
- [ ] Provide filters for language, module, service, and relationship type.
- [ ] Provide search for services, files, classes, methods, and APIs.
- [ ] Allow users to pin, annotate, group, and save useful views.
- [ ] Distinguish generated nodes from manually added design nodes.
- [ ] Allow users to inspect source evidence behind a node or edge.
- [ ] Use sensible abstraction/filtering defaults to avoid visual clutter.

## 4.8 Execution-flow and dependency analysis

- [ ] Trace entry points to downstream calls where supported.
- [ ] Show callers and callees for selected symbols.
- [ ] Show dependencies crossing module/service boundaries.
- [ ] Identify cycles and suspicious dependency patterns where possible.
- [ ] Show database and messaging interactions when discoverable.
- [ ] Explain unresolved or dynamic relationships.
- [ ] Let users select a flow and generate a focused diagram.
- [ ] Never claim complete runtime execution order from static call graphs alone.

## 4.9 Change-impact analysis

**Goal:** Help engineers understand likely impact before changing code.

- [ ] Let users select a class, method, API, or component.
- [ ] Find direct callers, references, implementations, and dependent modules.
- [ ] Expand impact analysis to configurable relationship depth.
- [ ] Identify potentially affected tests.
- [ ] Identify cross-service dependencies where evidence exists.
- [ ] Explain why each item is considered impacted.
- [ ] Distinguish direct impact from indirect or speculative impact.
- [ ] Produce a concise change-impact report.
- [ ] Never automatically modify code as a result of impact analysis.

## 4.10 AI-assisted architecture understanding

> Built with the AI milestone (M12), not in M13.

- [ ] Allow users to ask questions about the analyzed architecture.
- [ ] Ground answers in the normalized model and source evidence.
- [ ] Cite relevant files, symbols, and line ranges where available.
- [ ] Explain end-to-end feature flows.
- [ ] Explain service responsibilities and dependencies.
- [ ] Explain the impact of a proposed change.
- [ ] Identify missing information and uncertainty.
- [ ] Let users jump from an AI answer to the relevant architecture node or source location.
- [ ] Never invent architecture details to make an answer appear complete.

## 4.11 Architecture-to-code traceability and future synchronization

Start with traceability. Do not begin with automatic code modification.

- [ ] Link architecture nodes to code entities that implement them.
- [ ] Show which code entities support a designed component.
- [ ] Identify designed components with no known implementation.
- [ ] Identify code components not represented in the architecture.
- [ ] Compare proposed architecture with analyzed implementation.
- [ ] Highlight possible architecture drift.
- [ ] Keep generated and manually designed architecture distinguishable.
- [ ] Later, explore generating implementation tasks from approved architecture changes.
- [ ] Require explicit user approval before code generation or modification.

## 4.12 Future relationship with simulation

- [ ] Identify architecture entities that can map to simulation components.
- [ ] Map discovered service boundaries and communication links where reliable.
- [ ] Allow users to add capacity, latency, throughput, and failure assumptions.
- [ ] Distinguish measured, inferred, and user-provided values.
- [ ] Do not claim realistic performance prediction from static source analysis alone.
- [ ] Reuse Artimus's simulation engine rather than embedding a separate simulation product in the code intelligence provider.

---

# 5. Suggested technical architecture

This is a starting proposal, not a mandate. The AI agent must compare it with the actual Artimus architecture before implementation.

```text
Artimus Application
|
+-- Repository Import & Workspace Manager
|   +-- Local repository selection
|   +-- Repository/version tracking
|   +-- Ignore and privacy rules
|
+-- Code Intelligence Orchestrator
|   +-- Language/framework detection
|   +-- Indexing lifecycle
|   +-- Incremental update manager
|   +-- Provider selection/fallback
|
+-- Code Intelligence Provider Interface
|   +-- SpannerCG Provider (candidate)
|   +-- AST/compiler/language tooling providers
|   +-- Future providers
|
+-- Normalization Layer
|   +-- Artimus Architecture IR
|
+-- Architecture Intelligence Services
|   +-- HLD Generator
|   +-- LLD Generator
|   +-- Dependency Analyzer
|   +-- Flow Analyzer
|   +-- Impact Analyzer
|   +-- Evidence/Provenance Manager
|
+-- AI Architecture Assistant
|   +-- Evidence-grounded questions and explanations
|
+-- Artimus Visualization
    +-- System HLD
    +-- Service LLD
    +-- Class/Method views
    +-- Sequence diagrams
    +-- Semantic zoom and breadcrumbs
```

## Architectural boundaries

- [ ] The provider extracts code intelligence; it does not own Artimus's product model.
- [ ] The normalization layer converts provider-specific data into Artimus IR.
- [ ] Visualization reads Artimus IR, not raw SpannerCG-specific schemas.
- [ ] AI answers use evidence from the IR and source references.
- [ ] Simulation consumes an explicit architecture/simulation model with stated assumptions.
- [ ] Repository access and indexing are isolated from the public-facing UI.
- [ ] Local and cloud execution modes, if both exist, are explicit and visible.

---

# 6. Privacy and deployment requirements

Privacy is a product requirement, not an optional setting.

- [ ] Support local repository analysis.
- [ ] Keep graph storage local by default for local-only workspaces.
- [ ] Do not require a Google Cloud account merely to analyze a local repository if the selected provider supports local operation.
- [ ] Verify provider licensing and local deployment requirements before bundling or redistributing anything.
- [ ] Make external AI/model calls explicit in the workspace privacy mode.
- [ ] Show whether prompts, snippets, metadata, embeddings, or graph data are sent externally.
- [ ] Provide a strict local-only mode that disables external code-context transmission.
- [ ] Do not silently fall back to hosted AI.
- [ ] Provide repository exclusions and secret filtering.
- [ ] Provide a clear way to delete local indexes and cached analysis.
- [ ] Document local data locations and retention.
- [ ] Respect company policies and user permissions.

**Important:** Local indexing does not guarantee private AI inference. If a hosted model receives code context, that context leaves the machine. Strict local-only operation requires a compatible local model and an agent/runtime that does not transmit code context externally.

---

# 7. Non-goals — do not build prematurely

- [ ] Do not build a full IDE.
- [ ] Do not attempt to replace Claude Code, Codex, Cursor, or existing developer tools.
- [ ] Do not build a general-purpose diagramming competitor before validating architecture intelligence.
- [ ] Do not make SpannerCG mandatory or expose its setup complexity to users.
- [ ] Do not assume static analysis can fully reconstruct runtime behavior.
- [ ] Do not build sophisticated performance simulation solely from source code without runtime data and assumptions.
- [ ] Do not automatically refactor or rewrite a repository.
- [ ] Do not add every language/framework at once; prioritize based on user demand and representative repository tests.
- [ ] Do not build collaboration, enterprise administration, or large-scale hosted indexing unless validation shows these are necessary.
- [ ] Do not prioritize animation over accurate, useful architecture data.

---

# 8. Suggested implementation milestones

The current slices are in `ARTIMUS_MASTER_CHECKLIST.md` §40. Phase 2 already covers much of Milestones 2 and 3 below; M13 covers Milestones 4 and 5; the rest comes later. Each milestone should be independently testable.

## Milestone 0 — Discovery and technical validation

- [ ] Review completed Phase 1–2 implementation.
- [ ] Review the current architecture model and repository-ingestion pipeline.
- [ ] Define the first supported repository/language target.
- [ ] Evaluate SpannerCG and at least one alternative analysis approach.
- [ ] Verify local installation, licensing, resource requirements, and supported platforms.
- [ ] Build a proof of concept against a representative repository.
- [ ] Measure extraction quality and indexing time.
- [ ] Decide whether SpannerCG should be bundled, provisioned, optional, or replaced.
- [ ] Approve the Phase 4 technical design.

**Exit condition:** A documented technical decision backed by a working proof of concept.

## Milestone 1 — Architecture IR

- [ ] Define and version the initial Artimus Architecture IR.
- [ ] Define entity and relationship types.
- [ ] Define source provenance and confidence.
- [ ] Define provider adapter contracts.
- [ ] Add schema validation and tests.
- [ ] Document unsupported and ambiguous relationships.

**Exit condition:** A provider can produce normalized architecture data that Artimus can store and query.

## Milestone 2 — Local repository intelligence

- [ ] Import a local repository.
- [ ] Detect its structure and supported technologies.
- [ ] Run the selected analysis provider.
- [ ] Store the normalized graph locally.
- [ ] Show indexing progress and diagnostics.
- [ ] Support cancellation and re-indexing.
- [ ] Add ignore rules and secret exclusions.
- [ ] Test on a representative medium-sized repository.

**Exit condition:** A user can import and analyze a supported repository without manually configuring the underlying graph infrastructure.

## Milestone 3 — Automatic HLD generation

- [ ] Generate a system-level architecture view.
- [ ] Group modules and services.
- [ ] Show major dependencies and integrations where supported.
- [ ] Link nodes to source evidence.
- [ ] Allow search, filters, and annotations.
- [ ] Provide uncertainty and coverage indicators.

**Exit condition:** An engineer can use the generated HLD to understand the major structure of a real repository.

## Milestone 4 — Service LLD and semantic zoom

- [ ] Add nested architecture scopes.
- [ ] Implement click-to-zoom into a service.
- [ ] Generate service-level internal component views.
- [ ] Add breadcrumbs and zoom-out navigation.
- [ ] Preserve navigation and viewport context.
- [ ] Support shared nodes and cross-scope relationships.
- [ ] Add accessible non-animated navigation.

**Exit condition:** An engineer can move from system HLD into a service LLD and back without losing context.

## Milestone 5 — Class, method, and execution views

- [ ] Generate class/interface dependency views.
- [ ] Show method callers and callees where supported.
- [ ] Generate selected execution-flow diagrams.
- [ ] Generate sequence diagrams where evidence is sufficient.
- [ ] Link items to source locations where available.
- [ ] Clearly label inferred or incomplete flows.

**Exit condition:** An engineer can investigate a selected service or feature down to useful code-level details.

## Milestone 6 — Impact analysis and AI questions

> The AI questions wait for the AI milestone (M12).

- [ ] Implement direct and configurable-depth dependency analysis.
- [ ] Identify potentially affected tests.
- [ ] Generate evidence-backed impact reports.
- [ ] Add architecture question-and-answer workflows.
- [ ] Link answers to architecture nodes and source locations.
- [ ] Test uncertainty handling and hallucination resistance.

**Exit condition:** Engineers can answer real repository questions and assess a proposed code change.

## Milestone 7 — Traceability and polish

- [ ] Compare designed architecture with analyzed implementation.
- [ ] Highlight possible architecture drift.
- [ ] Improve incremental indexing.
- [ ] Improve performance and resource management.
- [ ] Add recovery and diagnostics.
- [ ] Complete privacy and security review.
- [ ] Conduct usability testing with experienced engineers.
- [ ] Reprioritize based on observed usage.

**Exit condition:** The feature is reliable for repeated engineering use, not just a successful demo.

---

# 9. MVP validation — prove usefulness before expanding

The first release should answer:

**Can Artimus help an experienced engineer understand an unfamiliar repository faster and more reliably than their existing workflow?**

Test with:

- [ ] 5–10 experienced engineers.
- [ ] At least two representative, non-trivial repositories.
- [ ] Real onboarding, debugging, and change-impact tasks.
- [ ] Comparison against the engineers' existing tools and workflow.

Observe whether users can:

- [ ] Find the service responsible for a feature.
- [ ] Understand the major request/data flow.
- [ ] Navigate from HLD to a service's LLD.
- [ ] Find relevant classes and methods.
- [ ] Identify important dependencies.
- [ ] Understand likely impact of a change.
- [ ] Verify answers using source evidence.

Measure:

- [ ] Time to answer representative engineering questions.
- [ ] Accuracy of generated entities and relationships.
- [ ] Percentage of important architecture elements discovered.
- [ ] Indexing time and local resource consumption.
- [ ] Frequency of corrections required.
- [ ] Whether users return to Artimus for another task.
- [ ] Whether users would recommend or pay for the workflow.

Do not treat positive feedback alone as validation. Repeated usage is stronger evidence.

---

# 10. Definition of success

Phase 4 is not complete merely because all planned screens exist. It is successful when:

- [ ] A user can import a supported repository without manually setting up analysis infrastructure.
- [ ] Artimus produces a useful, evidence-backed HLD.
- [ ] A user can semantically zoom into a service and explore its LLD.
- [ ] A user can inspect relevant classes, methods, dependencies, and supported execution flows.
- [ ] Architecture elements can be traced back to source evidence.
- [ ] A user can investigate likely change impact.
- [ ] The product communicates uncertainty and incomplete analysis honestly.
- [ ] Private repository analysis can remain local.
- [ ] The implementation is maintainable and not tightly coupled to one graph provider.
- [ ] Experienced engineers find the product useful in real work.

---

# 11. Open decisions — do not guess

Decide these with the owner. Python and Java come first (decided 2026-12-29):

- [ ] Which languages/frameworks should be supported first?
- [ ] Is Artimus primarily a web app, desktop app, or hybrid?
- [ ] What local companion/runtime architecture best fits the product?
- [ ] Should SpannerCG be bundled, downloaded on demand, or optional?
- [ ] Which local graph storage option is practical across supported operating systems?
- [ ] What is the initial maximum repository size?
- [ ] Which analysis capabilities must work offline?
- [ ] Which local model/runtime, if any, is required for strict local-only AI?
- [ ] How should Artimus represent runtime-observed traces versus static analysis?
- [ ] Which architecture and diagram formats should be importable/exportable?
- [ ] What is the boundary between generated architecture and user-authored design?
- [ ] What level of architecture/code synchronization is safe and useful for the first release?

---

# 12. Final instruction to future AI agents

Do not interpret this document as permission to build everything immediately.

First understand the existing Artimus project. Validate this document's assumptions against the code, and build only what the owner has approved in `ARTIMUS_MASTER_CHECKLIST.md` §40.

Build the smallest useful slice first:

1. Import a repository.
2. Understand its structure.
3. Generate an evidence-backed HLD.
4. Zoom into a service.
5. Explore its LLD.
6. Trace useful dependencies and execution flows.

Only expand after this workflow is accurate, understandable, private where required, and useful to real engineers.

**The goal is not to build the biggest architecture tool. The goal is to make understanding and engineering complex software systems materially easier.**
