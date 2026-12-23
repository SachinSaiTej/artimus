# Artimus — Vision & Roadmap

Where Artimus is going, and how the Phase 1 foundation we built bridges to it.
This is the "first step toward the ultimate project" context: read it alongside
`ARTIMUS_MASTER_CHECKLIST.md` (PART A §1 is the canonical vision) and
`AI_HANDOFF.md`.

## Motto & positioning (decided 2026-12-23)

> **A flight simulator for system design — Design it. Load it. Break it. Explain it.**

Simulate before you build. **Primary persona:** system-design learners and
interview candidates; working engineers/architects become the target once
Phase 2 ingestion lands. **Goal:** portfolio + learning vehicle now, with a real
product kept possible. **Build order (2026-12-23):** foundations → learner
features → Phase 2 ingestion → Phase 3 AI. The full future-scope backlog lives in
`ARTIMUS_MASTER_CHECKLIST.md` **PART L (§34)**.

## The long-term product (three phases)

1. **Phase 1 — Visual Architecture Engineering** *(current; substantially complete)*
   Create/edit architectures, validate them, simulate traffic & failures, inspect
   behaviour. Deterministic core, **no AI**.
2. **Phase 2 — Codebase Intelligence**
   Ingest an existing codebase and map its components, dependencies, and
   end-to-end flows into an AAL document — so a real system can be visualized and
   simulated, not just hand-drawn.
3. **Phase 3 — AI-assisted Architecture Engineering**
   Generate, explain, modify, compare, and improve architectures with AI — always
   by proposing **structured, validated operations**, never free-form writes.

**Principle that makes this possible:** a deterministic, explainable, vendor-neutral
core that is useful *before* any AI exists. AI and ingestion are additive layers
on top of the same AAL document + validation + simulation seams.

## Why Phase 1 is the right first step

Everything later phases need already exists as a clean, tested seam:

| Need in Phase 2/3 | Provided by Phase 1 |
|---|---|
| A canonical, machine-readable model of a system | **AAL v1** (`@artimus/aal-spec`) — typed, Zod-validated, import/export round-tripping JSON |
| A way to reject bad changes (human *or* AI or ingested) | **Validation interface** — `validateAalDocument` returns structured issues (severity, code, message, entity ids) |
| A way to answer "what happens under load / failure?" | **Simulation interface** — `simulateWorkload` / fault injection return machine-readable results |
| Portable, versioned definitions | Import/export + **snapshots** (version history) + **scenarios** + **run history** |
| A storage boundary that can move to the cloud | **`ArtimusRepository` seam** — swap IndexedDB for FastAPI+Postgres with no caller changes |

## AI-readiness interface boundaries (§13) — status

Phase 3 AI must act only through these interfaces, passing the **same domain
validation as user edits**. Current state of each seam:

| Interface | Status | Where / what's needed |
|---|---|---|
| **Validation** | ✅ Clean seam | `validateAalDocument` (structured issues). |
| **Simulation** | ✅ Clean seam | `simulateWorkload`, `applyFaults`, `computeLoadSweep` (deterministic, machine-readable). |
| **Query** (topology/components/config) | ✅ Implicit | The AAL document *is* the structured query surface; read it directly. |
| **Command** (validated add/update/connect/disconnect/remove) | ⚠️ Partial | Mutations live inline in `EditorApp` (mutate `docRef` + revalidate). **Extract** into a reusable `applyCommand(doc, op) → { doc, issues }` module so AI/ingestion reuse the exact same validated path. This is the top pre-Phase-2 refactor. |
| **Explanation** (metric definitions, assumptions, evidence) | ⚠️ Partial | Assumptions live in `docs/simulation/SIMULATION_MODEL.md` and inline units; not yet a structured, queryable interface. |
| **Version/diff** | ⚠️ Partial | Snapshots exist (`createVersion`/`restoreVersion`); a structured **diff** between two AAL docs is not yet implemented. |

## Known Phase 1 deferrals (deliberate, not gaps to silently fix)

- **Analytical, not discrete-event, simulation** (approved at M4). Consequences:
  no percentile latency, no explicit drop-rate, no time-series/queue-depth-over-time.
  These arrive with a future **stochastic / time-stepped mode** (the seeded
  `createRng` seam is already in place).
- **Temporal failure recovery** ("recover after N seconds") — needs the same
  time-stepped mode. Steady-state "recovery" today = re-run without the fault.
- **Cloud backend** (FastAPI + Postgres) — reserved behind `ArtimusRepository`.

## Recommended next steps (in order)

1. **Extract the command interface** (`applyCommand`) — unblocks both Phase 2 and
   Phase 3 and is pure refactor with tests.
2. **AAL diff** — structured change set between two documents (Version/diff seam).
3. **Backend slice** — implement `ArtimusRepository` over FastAPI + Postgres;
   reuse the AAL Zod schema server-side.
4. **Phase 2 ingestion spike** — parse a small real repo into an AAL document
   through the command interface.
5. **Stochastic simulation mode** — unlock percentiles, time-series, queue depth,
   temporal recovery.
