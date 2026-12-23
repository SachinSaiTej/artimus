# Artimus — Next-Phase Handoff

Written for: an AI session (or engineer) picking up Artimus to build **Phase 2
and Phase 3**. Phase 1 is done; this document is the on-ramp to everything after.

Start here, then read, in order: `docs/VISION_AND_ROADMAP.md` (the why + seam
map), `AI_HANDOFF.md` (how the Phase-1 codebase works and its invariants), and
`ARTIMUS_MASTER_CHECKLIST.md` (the single source of truth for scope/progress).
The original, full product brief is `ARTIMUS_ALL_IN_ONE_MASTER.md`.

---

## 1. The ultimate goal

Artimus is a **System Design & Architecture Engineering Platform**. It helps
engineers model systems, represent them in a structured language (**AAL**), and
simulate behaviour under traffic, capacity limits, and failures. It grows in
three phases:

1. **Phase 1 — Visual Architecture Engineering** ✅ *done.* Create/edit/validate
   architectures; deterministic simulation of traffic & failures. **No AI.**
2. **Phase 2 — Codebase Intelligence.** Ingest an existing codebase and map its
   components, dependencies, and end-to-end flows into an AAL document — so a
   *real* system can be visualized and simulated, not just hand-drawn.
3. **Phase 3 — AI-assisted Architecture Engineering.** Generate, explain, modify,
   compare, and improve architectures with AI — always by proposing **structured,
   validated operations**, never free-form writes to the model or DB.

Product priority order (from the master brief, never invert): correct domain
model → stable AAL → reliable editing → explainable deterministic simulation →
useful visual experience → clean AI integration boundaries.

Target Phase-3 AI workflows (what "done" eventually looks like):
- "Describe an e-commerce system" → AI proposes a validated architecture.
- "Add caching" → AI proposes a validated architecture *operation*.
- "What happens at 100K RPS?" → Artimus configures and runs a simulation.
- "Why is this DB overloaded?" → AI interprets simulation metrics + evidence.
- "Improve availability" / "compare these two" → AI proposes changes / runs
  comparable simulations.

## 2. What already exists to build on (the seams)

Phase 1 deliberately built the interfaces the later phases need. Reuse them;
do not route around them.

| Capability | Where | Use it for |
|---|---|---|
| Canonical model | `@artimus/aal-spec` (Zod schema, types, catalogue, parse/serialize) | The one representation Phase 2 ingests *into* and Phase 3 edits. |
| Validation interface | `validateAalDocument` → structured issues | Reject any bad change — human, ingested, or AI-proposed — identically. |
| Simulation interface | `@artimus/simulation-engine`: `simulateWorkload`, `applyFaults`, `computeLoadSweep` | Answer "what happens under load/failure?" with machine-readable results. |
| Storage seam | `ArtimusRepository` (IndexedDB today) | Swap in FastAPI+Postgres with zero caller changes. |
| Portability | import/export, snapshots, scenarios, run history | Versioned, shareable, diff-able definitions. |

## 3. The gap between here and Phase 2/3

The AI-readiness boundaries (master brief §13) are mostly real seams, with three
that still need work before AI/ingestion can lean on them. Full status is in
`docs/VISION_AND_ROADMAP.md`; the short version:

- ✅ Validation, Simulation, Query — clean.
- ⚠️ **Command interface** — mutations are inline in `apps/web/src/editor/EditorApp.tsx`.
  **This is the #1 blocker.** Extract an `applyCommand(doc, op) → { doc, issues }`
  module (operations: addComponent, updateComponent, connect, disconnect, remove,
  …) so the editor, ingestion, and AI all mutate through the same validated path.
- ⚠️ **Version/diff** — snapshots exist; a structured AAL *diff* does not.
- ⚠️ **Explanation** — assumptions live in docs; not yet a queryable interface.

## 4. Recommended build order

Each item = its own branch, with tests and a checklist reconcile.

**Foundations (do before Phase 2 proper):**
1. **Extract `applyCommand`** into `@artimus/aal-spec` (or a new `aal-commands`
   package). Pure, heavily tested. Re-point `EditorApp` at it. Unblocks 2 & 3.
2. **AAL diff** — `diffDocuments(a, b)` → structured change set. Powers
   version compare and "show me what the AI changed."
3. **Backend slice** — implement `ArtimusRepository` over FastAPI + Postgres
   (brief §7/§8). Reuse the AAL Zod schema server-side; add authn/authz, per-user
   isolation, parameterized queries. Keep the seam identical.

**Phase 2 — Codebase Intelligence:**
4. **Ingestion spike** — pick one language/framework; parse a small real repo
   (imports/calls/configs) into an AAL document *through `applyCommand`*. Map
   detected services/datastores/queues to catalogue types; leave unknowns as
   generic components. Acceptance: a real repo renders + simulates.
5. Iterate on mappers, dependency extraction, and end-to-end flow detection.

**Enablers for better simulation (any time):**
6. **Stochastic / time-stepped simulation mode** — unlocks percentile latency,
   drop rate, time-series charts, queue depth over time, and temporal recovery.
   The seeded PRNG seam (`createRng`) is already there. This closes the remaining
   §3.6/§3.8 PRD items that the analytical model deferred.

**Phase 3 — AI-assisted (only after the command interface exists):**
7. Wire an AI layer that emits **AAL commands** (via tool/function calling with a
   schema), each passed through `applyCommand` + `validateAalDocument` before it
   touches state. Never let the model write the DB or raw AAL directly.
8. Then layer the workflows in §1 (generate / explain / modify / compare /
   improve), each with evals (brief §12 / cohort map §25).

## 5. Invariants that still hold

- **`main` is always a known-good restore point.** Branch → verify → merge
  `--no-ff`. Push only when the user asks.
- **Only the user marks a checklist item "done"** (after they test it).
- **Validate at every boundary.** Ingested code and AI output are *untrusted* —
  they go through the same `validateAalDocument` as human edits.
- **AI proposes, it does not write.** All AI mutations are structured operations
  through the command + validation seams.
- **Version the AAL; document migrations.** Don't change it casually.
- **Deterministic core stays deterministic.** AI is an additive layer, never a
  dependency of editing/validation/simulation.
- TypeScript strictness, conventional commits, tests+docs-before-done — see
  `AI_HANDOFF.md` §2–3.

## 6. When Phase 3 AI work starts

- Use the **latest Claude models** available in the environment (e.g. the Claude
  Opus / Sonnet 5.x family) — check the environment's model list at that time.
- Treat model output as untrusted; enforce schemas on tool calls.
- Keep AI optional: the product must remain fully usable with AI turned off.
- This flips the Phase-1 "no AI" rule **only** for Phase 3 work on its own
  branches — Phase 1/2 code paths stay AI-free.

## 7. Quick orientation commands

```bash
npm install
npm run dev        # http://127.0.0.1:5173  (not localhost)
npm run verify     # typecheck + all tests (116 today)
npm run build      # production build → apps/web/dist
```

Key files to read first: `apps/web/src/editor/EditorApp.tsx` (state owner +
where the command interface must be extracted from), `packages/aal-spec/src/*`
(the model), `packages/simulation-engine/src/{simulate,graph,faults}.ts`, and
`apps/web/src/persistence/repository.ts` (the storage seam to re-implement for
the backend).
