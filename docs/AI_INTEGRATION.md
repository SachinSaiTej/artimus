# To do: AI integration

The last open part of Artimus. Nothing here is built yet. Everything else works without AI and must
keep doing so.

## Goal

Let users describe, question, and improve a design in plain language. The AI proposes, Artimus
checks, and the user approves.

- "Design an online shop": a complete, valid architecture.
- "Add caching": a change shown as a before and after, to accept or reject.
- "What happens at 100,000 requests per second?": a real simulation run, then an explanation.
- "Why is this database overloaded?": an answer based on the simulation's own numbers.
- "Review this design": single points of failure, bottlenecks, and risks, with evidence.
- "What does this service do?": for designs made from code, with the file and line of each claim.

## Rules

- **The AI never writes to a design directly.** It proposes commands; `applyCommand` and validation
  treat them like any other edit, and the user approves the difference.
- **Its output is untrusted.** Tool calls are checked against schemas.
- **It does not invent numbers.** Results come from the simulation, claims about code from the code map.
- **It is optional.** With AI off, nothing is missing from the rest of the product.

## Already decided

| Topic | Decision |
|---|---|
| Server | Python and FastAPI in `services/api`, in Docker. It handles model calls, prompts, and tracing |
| Model | Claude, through the official Anthropic Python SDK behind a small `LlmClient`. Newest models at that time. No agent framework |
| Keys | Each user brings their own API key. The server passes it on and never stores it |
| Tools | Run in the browser, in TypeScript: apply commands, validate, simulate, compare |
| Shared types | Python models are generated from the AAL JSON Schema. CI fails when they differ |
| Quality | Test sets for every kind of request, run without the app, with latency, tokens, and tool calls recorded |

**Open:** which request to build first, what the test sets contain, and where it is hosted.

## Tasks

- [ ] Server with the user's own key
- [ ] Generated Python models and the CI check
- [ ] Tool loop in the browser, with proposals shown as differences to approve
- [ ] Create a design from a description
- [ ] Change an existing design
- [ ] Explain simulation results
- [ ] Review a design, and compare alternatives
- [ ] Answer questions about designs made from code
- [ ] Test sets and tracing

## What it builds on

| Need | Where |
|---|---|
| Read a design | The AAL document; `readFlows` and `readCodeMap` for code |
| Change a design | `applyCommand` and `batch` in `@artimus/aal-spec` ([Commands](aal/COMMANDS.md)) |
| Check a design | `validateAalDocument` ([Rules](aal/VALIDATION_RULES.md)) |
| Show a change | `diffDocuments` ([Diff](aal/DIFF.md)) |
| Simulate | `simulateWorkload`, `applyFaults`, and stochastic mode in `@artimus/simulation-engine` |
| Explain a result | `explainComponent`, `METRIC_DEFINITIONS`, `MODEL_ASSUMPTIONS` ([Model](simulation/SIMULATION_MODEL.md)) |
