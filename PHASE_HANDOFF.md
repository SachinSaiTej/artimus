# Artimus — Next-Phase Handoff

Written for: an AI session (or engineer) picking up Artimus to build **Phase 3**.
Phases 1 and 2 and the zoom part of Phase 4 are done; this document is the on-ramp to everything after.

Start here, then read, in order: `docs/VISION_AND_ROADMAP.md` (the why + seam
map), `AI_HANDOFF.md` (how the Phase-1 codebase works and its invariants), and
`ARTIMUS_MASTER_CHECKLIST.md` (the single source of truth for scope/progress).
The original, full product brief is `ARTIMUS_ALL_IN_ONE_MASTER.md`.

---

## 1. The ultimate goal

Artimus is a **System Design & Architecture Engineering Platform**. It helps
engineers model systems, represent them in a structured language (**AAL**), and
simulate behaviour under traffic, capacity limits, and failures. It grows in
four phases (Phase 4 is built before Phase 3; owner, 2026-12-30):

1. **Phase 1 — Visual Architecture Engineering** ✅ *done.* Create/edit/validate
   architectures; deterministic simulation of traffic & failures. **No AI.**
2. **Phase 2 — Codebase Intelligence** ✅ *done.* Ingest an existing codebase and map its
   components, dependencies, and end-to-end flows into an AAL document — so a
   *real* system can be visualized and simulated, not just hand-drawn.
3. **Phase 3 — AI-assisted Architecture Engineering.** Generate, explain, modify,
   compare, and improve architectures with AI — always by proposing **structured,
   validated operations**, never free-form writes to the model or DB.
4. **Phase 4 — Deep code view** ✅ *zoom done (M13); change impact later.* Zoom from the system design into a
   service, its classes and methods, and the calls behind an API. **No AI.**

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
- ✅ **Command interface** — done in M8 slice 4: `applyCommand` + `batch` in
  `@artimus/aal-spec` (`docs/aal/COMMANDS.md`); the editor edits only through it.
  *(Original note:)* Extract an `applyCommand(doc, op) → { doc, issues }`
  module (operations: addComponent, updateComponent, connect, disconnect, remove,
  …) so the editor, ingestion, and AI all mutate through the same validated path.
- ⚠️ **Version/diff** — snapshots exist; a structured AAL *diff* does not.
- ⚠️ **Explanation** — assumptions live in docs; not yet a queryable interface.

## 4. Build order (decided 2026-12-23)

The order was settled in a design grilling and is the source of truth in
`ARTIMUS_MASTER_CHECKLIST.md` **PART M (§35–§40)**; decisions + rationale are in
**PART H**, the full idea backlog in **PART L §34**.

1. **M8 Foundations** — complete, owner verified 2026-12-29: legacy cleanup, CI, Playwright smoke,
   `applyCommand` (+ `batch`), `diffDocuments`, explanation interface, code-split.
2. **M9 Learner I** — complete, owner verified 2026-12-29: templates, PNG/SVG export, stochastic mode, availability + SPOF.
3. **M10 Phase 2** — complete, owner verified 2026-12-29: `artimus ingest` reads Python + Java source and compose / k8s / Terraform into components, connections, and API paths; the editor's **APIs** view shows each path; re-ingest merge. No AI. See `docs/ingest/INGEST.md`. Phase 4 scope: `PHASE_4_DEEP_CODE_INTELLIGENCE_AND_LLD_SCOPE.md`.
4. **M11 Learner II** — complete, owner verified 2026-12-30: scheduled jobs, retries/timeouts/breakers, cost, challenge mode, share links.
5. **M13 Phase 4** — complete, owner verified 2026-12-30: HLD→LLD zoom (§40). Code: `packages/ingest/src/code/code-map.ts`, `apps/web/src/code/`.
6. **M12 Phase 3** — after M13: FastAPI + Claude, client-run tools, BYOK, evals.

**Branching:** M8–M11 and M13 are on `main` (M13 merged 2026-12-30).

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
  branches — Phase 1, 2, and 4 code paths stay AI-free.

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
