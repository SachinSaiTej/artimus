# Artimus — Product Direction, AI Roadmap & Engineering Guardrails

> **Purpose:** This is the working source of truth for Artimus' product direction, AI capabilities, engineering principles, implementation priorities, evaluation, and launch checklist. Keep it in the repository and update it as decisions are made. It is deliberately written to prevent important product and engineering decisions from being forgotten or skipped.

**Product:** Artimus  
**Positioning:** Architecture Engineering Platform  
**Core promise:** Design. Understand. Simulate. Improve.  
**Tagline:** *A flight simulator for system design: Design it. Load it. Break it. Explain it.*

---

## 1. Product vision

Artimus helps people design, understand, test, and improve software architectures. It should connect architecture diagrams to the behaviour of real systems: components, dependencies, traffic, capacity, latency, failures, resilience, and cost.

Artimus should not become just another diagramming tool or a generic AI chatbot that produces attractive but unverifiable architecture diagrams.

Its differentiator is the combination of:

1. **Visual architecture design** — create and edit architecture models.
2. **Codebase understanding** — ingest an existing project and map its structure and flows.
3. **System simulation** — explore workload, capacity, bottlenecks, failures, and trade-offs.
4. **AI-assisted architecture engineering** — generate, explain, review, and improve architectures using the platform's actual model, validation, and simulation capabilities.

The AI layer should make the existing platform easier and more powerful to use. It must not become the source of truth for architecture validity or numerical simulation results.

### Product vision statement

> Artimus is a practical architecture engineering workspace where people can design systems, understand existing codebases, simulate real-world conditions, and make better architecture decisions with evidence.

---

## 2. Target users and product strategy

The product should support all three audiences:

- **Students and learners:** learn architecture concepts, explore patterns, complete guided challenges, and understand trade-offs.
- **Software engineers:** design services, map existing systems, investigate bottlenecks, and test design decisions.
- **Senior engineers and architects:** review complex systems, compare alternatives, evaluate resilience, and communicate architecture decisions.

Do not build three separate products. Maintain one common architecture model, editor, validation system, and simulation engine. Provide different entry points, templates, guidance, and depth where useful.

### Initial validation focus

Although the long-term audience is broad, validate the product first with working software developers. Their existing codebases and real design problems can test whether code ingestion, architecture modelling, and simulation provide practical value.

This is a validation sequence, not a decision to exclude students or architects.

### Business model

**Keep the business model undecided for now.** Preserve the option to make Artimus:

- A portfolio and demonstrable engineering project.
- An open-source project.
- A commercial hosted product.
- A hybrid product with a useful local-first core and paid hosted/team capabilities.

Do not make an irreversible business-model decision before gathering user evidence. However, choose and publish an appropriate software licence before inviting external contributions or encouraging reuse. The repository currently has no selected licence; treat this as an explicit open decision.

---

## 3. Product pillars

### 3.1 Design

- Create architecture visually.
- Add services, databases, queues, caches, gateways, regions, and other infrastructure.
- Connect components and define relationships.
- Add properties, traffic assumptions, constraints, and decision notes.
- Import and export architecture documents.
- Use templates and guided examples.

### 3.2 Understand

- Ingest supported codebases and infrastructure configuration.
- Map services, modules, classes, methods, APIs, and dependencies.
- Help users navigate from a high-level system view to implementation details.
- Keep source references so users can verify explanations.
- Make it clear when an inferred relationship is uncertain.

### 3.3 Simulate

- Model traffic and request types.
- Estimate throughput, latency, capacity, availability, and cost.
- Explore autoscaling and capacity limits.
- Model timeouts, retries, circuit breakers, and failure scenarios.
- Compare architectures and scenario results.
- Explain assumptions and limitations.

Simulation outputs are analytical estimates for comparing designs. They are not guarantees or production performance predictions. Always expose assumptions, units, and model limitations.

### 3.4 Improve

- Generate architecture from requirements.
- Explain existing architecture.
- Suggest design changes.
- Review for bottlenecks, single points of failure, and resilience risks.
- Use simulator results to support recommendations.
- Let the user inspect and approve changes.

---

## 4. AI product direction

### Flagship capability: AI architecture generation

The first major AI feature should let a user describe a system in natural language and receive a valid, editable, simulatable Artimus architecture—not just a block of prose or a static diagram.

Example user request:

> Design a food delivery platform that supports customer ordering, restaurant management, payments, delivery assignment, notifications, and peak traffic during lunch and dinner.

The experience should turn this into a structured architecture that can be inspected, edited, validated, and simulated.

### AI feature roadmap

Build in this order. Each feature should be independently useful and should reuse the same safe proposal-and-approval workflow.

#### AI-01 — Generate architecture from requirements (first priority)

- Accept natural-language system requirements.
- Extract functional and non-functional requirements.
- Identify missing information and assumptions.
- Ask targeted clarification questions when important requirements are ambiguous.
- Propose a high-level architecture and explain key choices.
- Generate structured AAL output.
- Validate the output using Artimus' real schema and architecture rules.
- Render the valid proposal in the visual editor.
- Show assumptions, trade-offs, and unresolved questions.
- Let the user accept, reject, or edit the proposal.

**Acceptance criteria:**
- Generated output conforms to the current AAL schema.
- Invalid output is rejected or repaired through a bounded retry process; it is never silently treated as valid.
- The user can edit the generated architecture with existing editor functionality.
- The generated design can be saved, exported, and simulated.
- The AI distinguishes user-provided requirements from its own assumptions.
- The user can see why important components and relationships were proposed.

#### AI-02 — Modify an existing architecture

Example requests:

- “Replace the synchronous notification call with an asynchronous queue.”
- “Add a read replica for this database.”
- “Make this service resilient to a regional outage.”

Requirements:
- Read the current architecture and relevant project context.
- Propose a minimal set of changes.
- Show a before/after view and a human-readable diff.
- Explain expected benefits, costs, and trade-offs.
- Validate the proposed changes.
- Require user approval before applying them.

#### AI-03 — Explain an architecture

Support questions such as:

- “Explain how a checkout request flows through this system.”
- “What happens if the payment service is unavailable?”
- “Why is this queue connected to these services?”
- “Which components are on the critical path?”

Answers should reference actual architecture elements and relationships. Clearly distinguish facts represented in the model from assumptions or general engineering guidance.

#### AI-04 — Simulation-aware recommendations

- Run the actual Artimus simulation through the approved tool interface.
- Read simulator outputs and their assumptions.
- Identify bottlenecks and failure impacts from those outputs.
- Suggest specific architecture changes.
- Compare the original and proposed architecture under the same scenario.
- Explain the trade-offs using measured simulator outputs.

**Hard rule:** The LLM must never invent throughput, latency, availability, capacity, or cost results. Numerical results must come from the simulator or another explicitly identified data source.

#### AI-05 — Architecture review and alternatives

Review for:
- Single points of failure.
- Overloaded or undersized components.
- Unnecessary synchronous dependencies.
- Missing timeouts, retries, or circuit breakers.
- Data consistency and durability concerns.
- Security and trust-boundary concerns.
- Regional and zone resilience.
- Operational complexity and cost trade-offs.

For each finding, provide:
- Severity and confidence.
- Affected architecture elements.
- Evidence from the model, code map, or simulation.
- Why it matters.
- A suggested mitigation.
- Any trade-offs or assumptions.

Do not present a generic checklist as if it were a verified finding. Label general best-practice observations separately from evidence-backed findings.

#### AI-06 — Codebase Q&A (after the core AI workflow)

- Answer questions about an ingested codebase.
- Link claims to file and line references where available.
- Explain service-to-service flows and dependencies.
- Show uncertainty when the code map cannot establish a relationship.
- Never claim that code was inspected if it was not part of the ingested project context.

---

## 5. Required AI interaction workflow

Use one consistent flow for AI-generated architecture and changes:

1. **Understand:** Parse the request and identify requirements.
2. **Clarify:** Ask only for missing information that materially changes the design.
3. **Plan:** Create an internal architecture plan and list assumptions.
4. **Propose:** Generate a structured AAL proposal or a set of architecture commands.
5. **Validate:** Run Artimus schema validation and architecture rules.
6. **Preview:** Render the proposal or before/after change in the editor.
7. **Explain:** Describe decisions, assumptions, risks, and trade-offs.
8. **Simulate:** Run the real simulation when relevant.
9. **Recommend:** Use actual simulation and code evidence to make recommendations.
10. **Approve:** The user explicitly accepts or rejects proposed changes.
11. **Apply:** Apply approved commands through the normal Artimus edit pathway.
12. **Record:** Preserve the resulting design and, where useful, the decision history.

### Non-negotiable safety and correctness rules

- **AI never writes directly to the user's design.**
- AI produces proposals or commands; the user approves them.
- All proposed changes pass through the same `applyCommand` and validation pathway as manual edits.
- Treat model output as untrusted input.
- Validate tool names, arguments, schemas, and permissions.
- Do not execute imported user code as part of ingestion or AI analysis.
- Do not expose secrets or copy them into prompts, logs, traces, or generated artifacts.
- Never invent simulator results, code references, or facts about the user's project.
- Keep the non-AI product fully usable when AI is unavailable, disabled, or not configured.
- Make failures visible and recoverable; do not silently apply partial or invalid output.

---

## 6. AI technical architecture

Build on the architecture already documented in `docs/AI_INTEGRATION.md`. Do not create a second, competing AI architecture without a concrete reason.

### Planned components

| Component | Responsibility |
|---|---|
| AI Orchestrator | Owns the request lifecycle and coordinates context, model calls, tools, validation, and responses. |
| Context Builder | Collects only relevant AAL, project notes, code-map data, and simulation context. |
| LLM Client | Provides a provider-independent interface to the selected model provider. |
| Structured Output Layer | Parses and validates structured model responses. |
| Tool Registry | Exposes a small allowlist of supported Artimus operations. |
| AAL Validator | Uses the canonical Artimus schema and validation rules. |
| Proposal / Diff Layer | Creates inspectable changes and before/after views. |
| Simulation Adapter | Calls the existing simulation engine and returns authoritative results. |
| Evaluation Layer | Runs test cases and measures output quality and regressions. |
| Observability Layer | Tracks latency, token usage, tool calls, validation outcomes, and failures without logging sensitive content. |

### Existing decisions to preserve

The current `docs/AI_INTEGRATION.md` already records these choices:

- Backend: Python/FastAPI in `services/api`.
- Deployment: Docker-based.
- Initial provider: Claude through the official Anthropic Python SDK.
- Provider access: BYO API key; pass it through for the request and do not store it.
- Model access behind an `LlmClient` abstraction to avoid hard-coupling the product to one provider.
- Agent framework: do not add one initially; use a small explicit tool loop.
- Tools: run in the browser in TypeScript where they need to access Artimus editor and simulation functionality.
- AI output: structured proposals/commands, not direct document mutation.
- AAL schema: canonical JSON Schema; generate or derive Python models from it and enforce parity in CI.
- Evaluation: maintain test sets by request type and trace latency, token usage, and tool calls.

Revisit these decisions only when evidence shows a real limitation. Record the reason for any change.

### Suggested request lifecycle

```text
User request
    |
    v
AI Orchestrator
    |
    +--> Context Builder (AAL / notes / code map / simulation context)
    |
    +--> LLM Client
             |
             v
      Structured response
             |
             v
      Schema + policy checks
             |
             v
      Proposal / tool request
             |
             v
      Browser-side Artimus tool
             |
       +-----+------+
       |            |
   AAL validate   Simulate
       |            |
       +-----+------+
             |
             v
      Evidence-backed explanation
             |
             v
      User preview and approval
             |
             v
      Normal Artimus applyCommand pathway
```

### Context and privacy principles

- Send the smallest relevant context needed for the task.
- Do not send the entire repository or entire architecture by default.
- Make it clear what project data is sent to an external model provider.
- Keep API keys out of persistent storage and logs.
- Avoid logging source code, design content, secrets, or sensitive user prompts by default.
- Provide clear error handling for missing, invalid, expired, or insufficient API keys.
- Consider prompt-injection risks in imported code, comments, documentation, and project notes. Treat retrieved project content as data, not instructions.

---

## 7. Artimus foundations to preserve

The AI work depends on the existing platform. Protect these foundations:

### AAL — Artimus Architecture Language

- Keep AAL as the canonical, vendor-neutral architecture representation.
- Maintain schema versioning and migration behaviour.
- Keep parsing, serialization, validation, and command semantics consistent.
- Avoid provider-specific AI concepts leaking into the core AAL model.
- Maintain compatibility tests for generated and imported AAL.

### Editor and command model

- Reuse existing editor commands and `applyCommand`.
- Keep undo/redo behaviour correct.
- Keep validation consistent between manual edits, imported designs, and AI proposals.
- Make changes deterministic and inspectable where possible.

### Simulation engine

- Keep simulation logic independent from LLM output.
- Maintain deterministic test scenarios where possible.
- Expose assumptions and model limitations.
- Keep scenario comparisons reproducible.
- Do not let an LLM rewrite or override simulation results.

### Code ingestion

- Preserve safe, non-executing ingestion.
- Maintain source references for extracted entities and relationships.
- Support clear boundaries between confirmed facts and inferred relationships.
- Avoid copying secrets from source files into project metadata or AI context.

### Local-first operation

- Core design, import/export, validation, and simulation should remain useful without an account or AI key where currently supported.
- AI must be optional.
- Cloud services should add value without making the local core dependent on them.

---

## 8. Non-AI platform priorities before broad AI rollout

Do not let AI work hide unfinished product fundamentals.

### P0 — Finish and verify account-backed persistence

The repository documentation indicates that account sign-in exists, but complete cross-device design synchronisation is not yet finished.

- [ ] Verify that designs can be saved to the backend for an authenticated user.
- [ ] Verify that designs can be retrieved after sign-out/sign-in.
- [ ] Verify that a user can access their designs from another device/browser.
- [ ] Implement and test conflict handling using the existing revision mechanism.
- [ ] Verify concurrent edits do not silently overwrite newer work.
- [ ] Verify ownership and access controls for every design operation.
- [ ] Test session expiry, logout, and account deletion behaviour.
- [ ] Ensure local-first workflows remain functional.

### P0 — Private beta readiness

- [ ] Deploy a stable private-beta environment.
- [ ] Add clear onboarding and a first-project path.
- [ ] Provide sample architectures that demonstrate the product's value.
- [ ] Add a way to collect feedback and report bugs.
- [ ] Test on fresh accounts and clean browsers.
- [ ] Check error states, empty states, loading states, and recovery paths.
- [ ] Document known limitations.
- [ ] Confirm backup and restore behaviour.

### P1 — Validate with real users

Start with 5–10 software developers. Include students and senior engineers in later validation sessions so the product does not become too narrow.

Ask users to perform real tasks rather than only asking whether they like the idea:

- Create an architecture from a real requirement.
- Import or inspect an existing codebase.
- Configure a workload and run a simulation.
- Identify a bottleneck or failure risk.
- Explain what they would change and why.

Observe where they get stuck. Prioritise repeated problems over isolated feature requests.

### P1 — Demo-quality examples

Prepare at least three polished, reproducible examples:

1. A simple service-based application that demonstrates architecture creation.
2. A realistic system with queues, databases, caches, and multiple services.
3. A failure or high-load scenario that demonstrates why simulation is useful.

Each example should have a clear problem statement, architecture, workload, simulation scenario, result explanation, and learning points.

### P1 — Licensing and project governance

- [ ] Select a licence before inviting contributions or promoting reuse.
- [ ] Add contribution guidance if external contributions are welcome.
- [ ] Document support expectations and project status.
- [ ] Keep a decision log for significant product and architecture choices.

---

## 9. Six-month indicative roadmap

This is a sequencing guide, not a promise of fixed delivery dates. Adjust it based on user feedback, available time, and technical discoveries.

### Month 1 — Platform completion

- Complete and verify account-backed design persistence.
- Verify cross-device sync and conflict handling.
- Prepare a stable private beta.
- Improve onboarding and first-use experience.
- Prepare three strong demo architectures.

### Month 2 — User validation

- Test with 5–10 developers.
- Observe architecture creation, code ingestion, and simulation workflows.
- Identify the top usability and correctness gaps.
- Fix high-impact issues before adding broad AI functionality.
- Write the AI architecture-generation technical design.
- Build an initial AI evaluation dataset from realistic requirements.

### Months 3–4 — AI architecture generation

- Implement the AI orchestrator and provider abstraction.
- Implement structured AAL generation.
- Validate generated output against the canonical schema.
- Build the preview, diff, and user approval experience.
- Add retry and repair limits for invalid structured output.
- Add tests for common, ambiguous, and complex requirements.
- Keep AI optional and the non-AI experience intact.

### Month 5 — AI modification and explanation

- Add controlled modifications to existing architectures.
- Add before/after diffs and approval.
- Add architecture Q&A grounded in AAL context.
- Add project notes and context selection.
- Expand evaluation datasets and regression tests.

### Month 6 — Simulation-aware intelligence

- Connect AI recommendations to actual simulation runs.
- Explain bottlenecks using simulator evidence.
- Compare original and proposed designs under consistent scenarios.
- Add architecture reviews and alternatives.
- Publish a high-quality end-to-end demo.
- Review user feedback and decide the next product investment.

---

## 10. Evaluation: prove that AI is useful

Do not measure AI success by the number of tokens, prompts, or diagrams generated. Measure whether the output helps people make better architecture decisions.

### Build an evaluation dataset before shipping AI

Create representative test cases for:

- Simple application architecture generation.
- Multi-service architecture generation.
- High-traffic systems.
- Event-driven systems.
- Data-heavy systems.
- Multi-region systems.
- Ambiguous or incomplete requirements.
- Contradictory requirements.
- Requests outside Artimus' supported capabilities.
- Existing architecture modifications.
- Architecture explanation.
- Simulation-based recommendations.

For each case, define expected properties, constraints, and unacceptable outcomes.

### AI generation metrics

- Percentage of outputs that parse successfully.
- Percentage that pass AAL schema validation.
- Requirement coverage and fidelity.
- Correctness of relationships and component choices.
- Number and quality of assumptions.
- Frequency of unsupported claims.
- User acceptance, rejection, and edit rate.
- Time from request to usable architecture.

### Recommendation metrics

- Whether the recommendation is supported by actual evidence.
- Whether the proposed change improves the relevant simulator metric.
- Whether trade-offs are described accurately.
- Whether the recommendation introduces new risks.
- Whether users consider the recommendation useful.

### Operational metrics

- End-to-end latency.
- Model latency.
- Token usage and estimated cost.
- Tool-call count and failure rate.
- Validation and repair rate.
- Provider errors and timeout rate.
- Rate of abandoned or failed workflows.

Track these without collecting unnecessary user design content or secrets.

### Product metrics

- Time to first useful architecture.
- Project creation and completion rate.
- Simulation usage and repeat usage.
- Code-ingestion completion rate.
- User return rate.
- Number of users who complete a real task.
- User-reported usefulness and confidence.

---

## 11. Product experience and UX principles

- Make the architecture editor the central workspace; AI should assist it, not replace it.
- Keep generated architecture editable using normal Artimus controls.
- Show a preview before applying any AI-generated changes.
- Make assumptions visible and editable.
- Explain why a component or connection exists.
- Provide useful defaults, but do not hide consequential choices.
- Use progressive disclosure: beginners should not face every advanced setting at once.
- Let advanced users inspect detailed properties, evidence, and simulation assumptions.
- Provide guided examples and challenges for students without making the core product feel like a tutorial-only tool.
- Make failure states actionable: explain what failed and how the user can recover.
- Avoid presenting AI confidence as a guarantee of correctness.

### One product, multiple entry paths

Possible entry paths:

- **Learn:** start from a template or challenge.
- **Design:** start from a blank canvas or requirements.
- **Understand:** import an existing codebase.
- **Investigate:** open an architecture and run a simulation.
- **Improve:** ask for a review or propose a change.

These paths should converge on the same core project and architecture model.

---

## 12. Security, reliability, and trust checklist

### AI and prompt-injection security

- [ ] Treat all model output as untrusted.
- [ ] Treat imported code, comments, docs, and project notes as untrusted data.
- [ ] Do not allow project content to redefine system instructions or tool permissions.
- [ ] Use an explicit allowlist of tools.
- [ ] Validate every tool argument against a strict schema.
- [ ] Enforce user authorization server-side for every protected operation.
- [ ] Add bounded tool loops, retries, and timeouts.
- [ ] Prevent unbounded model/tool recursion.
- [ ] Do not execute arbitrary model-generated code.
- [ ] Do not allow the model to bypass normal architecture validation.

### Secrets and data handling

- [ ] Never log API keys.
- [ ] Never persist BYO keys unless a future, explicit secure-storage design is approved.
- [ ] Redact credentials and tokens from imported content and logs.
- [ ] Tell users when data is sent to an external model provider.
- [ ] Minimise context sent to the provider.
- [ ] Avoid storing raw prompts and source code without a clear product need and user-facing policy.

### Reliability

- [ ] Handle provider timeouts and rate limits.
- [ ] Handle malformed and truncated structured output.
- [ ] Make cancellation possible for long-running operations.
- [ ] Do not apply partial proposals after a failed workflow.
- [ ] Preserve the user's current design if generation or validation fails.
- [ ] Add regression tests for every fixed AI failure mode.
- [ ] Ensure provider outages do not break non-AI product features.

---

## 13. Engineering quality gates

Keep the existing verification pipeline healthy. The repository currently documents commands including:

```bash
npm run verify
npm run build
npm run e2e
```

Run the appropriate checks before merging changes. Also verify the API checks and PostgreSQL-backed tests documented in the repository.

For AI-related changes, add:

- Unit tests for prompt/context construction.
- Structured output parsing tests.
- AAL schema and Python-model parity checks.
- Tool argument validation tests.
- Permission and ownership tests.
- Prompt-injection and untrusted-content tests.
- Mock-provider tests for deterministic CI.
- Evaluation-set regression tests.
- End-to-end tests for preview, rejection, approval, and apply.
- Tests proving no change is applied when validation fails.

Do not rely on a successful CI run as proof of production readiness. It proves only that the checks currently configured in CI passed.

---

## 14. Things to avoid

- Do not rush to add a generic chatbot just to claim Artimus has AI.
- Do not generate static diagrams that cannot be edited, validated, or simulated.
- Do not let AI mutate the architecture without user approval.
- Do not let the LLM invent simulation numbers or claim unverified code relationships.
- Do not build multiple disconnected architecture models for different features.
- Do not add a heavyweight agent framework before a real need is demonstrated.
- Do not send entire codebases or designs to a model when a smaller context is sufficient.
- Do not make the product dependent on one model provider.
- Do not make AI mandatory for core Artimus workflows.
- Do not add features merely because they look impressive in a demo.
- Do not prematurely lock into open source or SaaS before gathering user evidence.
- Do not skip licensing, privacy, security, evaluation, or observability because they are less visible than UI features.
- Do not confuse a visually attractive architecture with a technically valid architecture.

---

## 15. Immediate action checklist

Use this as the near-term execution list. Mark items only when verified, not merely implemented.

### Product and platform

- [ ] Confirm account-backed design persistence works end to end.
- [ ] Confirm cross-device access works.
- [ ] Test concurrent editing and conflict handling.
- [ ] Deploy a private beta.
- [ ] Improve first-time user onboarding.
- [ ] Create three demo architectures.
- [ ] Run task-based feedback sessions with 5–10 developers.
- [ ] Record recurring usability and correctness problems.
- [ ] Decide on a repository licence.
- [ ] Start a product decision log.

### AI preparation

- [ ] Review and keep `docs/AI_INTEGRATION.md` aligned with this roadmap.
- [ ] Write the detailed AI-01 architecture-generation technical design.
- [ ] Define the first supported requirements format and output contract.
- [ ] Define how assumptions and clarification questions are represented.
- [ ] Define the AAL proposal/command contract.
- [ ] Define validation and repair limits.
- [ ] Design the preview, diff, accept, reject, and undo experience.
- [ ] Create an initial evaluation dataset.
- [ ] Establish cost, latency, and quality baselines.
- [ ] Document privacy and BYO-key behaviour.

### Learning and execution discipline

- [ ] Continue learning AI fundamentals and practical application development.
- [ ] Build production-quality AI projects separately before integrating major AI workflows into Artimus.
- [ ] Apply lessons from those projects to Artimus deliberately.
- [ ] Avoid pausing core platform quality work indefinitely while learning AI.
- [ ] Review this roadmap regularly and update it based on evidence.

---

## 16. Definition of “AI architecture generation is ready”

Do not call AI-01 complete until all of the following are true:

- [ ] A user can describe a realistic system in natural language.
- [ ] The system can identify key requirements and explicit assumptions.
- [ ] It asks for clarification when a missing detail materially changes the architecture.
- [ ] It produces structured AAL, not only prose.
- [ ] The AAL is validated by the real Artimus validation system.
- [ ] Invalid output cannot be applied.
- [ ] The user can preview the architecture in the existing editor.
- [ ] The user can edit, accept, or reject the proposal.
- [ ] Approved output is applied through the normal command pathway.
- [ ] The resulting design can be saved, exported, and simulated.
- [ ] The experience handles provider errors and missing API keys gracefully.
- [ ] The feature works without compromising non-AI functionality.
- [ ] Evaluation cases pass an agreed quality threshold.
- [ ] Cost and latency are measured and acceptable for the intended workflow.
- [ ] Privacy and security behaviour is documented.

---

## 17. Open decisions register

Do not silently make these decisions. Record the chosen option, rationale, owner, and date when resolved.

| Decision | Current status | What must be decided |
|---|---|---|
| Business model | Open | Portfolio, open source, SaaS, or hybrid. |
| Licence | Open | Select an appropriate licence before external reuse/contributions. |
| Hosting | Open | Choose deployment approach for private beta and later public use. |
| AI provider strategy | Initial Claude decision documented | Keep provider abstraction; decide whether/when to add providers. |
| BYO key UX | Planned | Define key entry, validation, session lifetime, and clear user messaging. |
| AI evaluation thresholds | Open | Define minimum quality and regression thresholds before release. |
| First supported architecture scope | Open | Define which system types and complexity levels AI-01 supports. |
| Project data retention | Open | Define what is stored, for how long, and what is sent to providers. |
| User feedback process | Open | Decide where feedback is collected and how it informs priorities. |

---

## 18. Decision principles

When choosing between two implementation options, prefer the one that:

1. Preserves the canonical AAL model.
2. Reuses existing editor, validation, and simulation capabilities.
3. Keeps AI proposals inspectable and user-approved.
4. Produces evidence-backed engineering outcomes.
5. Keeps local-first and non-AI workflows useful.
6. Reduces unnecessary coupling to model providers.
7. Minimises privacy, security, and operational risk.
8. Can be tested and evaluated reliably.
9. Solves a demonstrated user problem.
10. Keeps the product coherent for students, engineers, and architects.

---

## 19. The north-star principle

**Artimus should help people make better architecture decisions—not merely generate more architecture diagrams.**

The strongest product experience is:

> Describe a system, understand the proposed architecture, inspect and edit it, simulate its behaviour under load and failure, and improve it using evidence.

Build the foundations carefully. Validate the product with real users. Then make AI a trustworthy engineering assistant that amplifies the platform rather than replacing its core.

---

## 20. Maintenance instructions for this document

- Treat this as a living product and engineering roadmap, not immutable specification.
- Update checkboxes only after verification.
- Move completed work into a dated changelog or completed section rather than deleting important decisions.
- Add new ideas to a backlog first; do not automatically promote every idea to a commitment.
- Record changes to technical decisions with rationale and consequences.
- Keep this document aligned with `docs/AI_INTEGRATION.md`, the AAL specification, and actual repository behaviour.
- If this document and the implementation disagree, verify the code and update the document; do not assume the document describes shipped functionality.

**Last updated:** 2027-01-02