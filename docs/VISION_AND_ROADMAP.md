# Artimus — Vision & Roadmap

> **A flight simulator for system design: Design it. Load it. Break it. Explain it.**

## Why Artimus exists

A system design usually ends as a drawing. A drawing cannot say whether the system survives a
busy day, what fails when a database goes down, or whether the code still looks like that a year
later. Artimus turns the drawing into something you can test before you build it, and connects it
to the real code once it exists.

**Who it is for:** first, people learning system design or preparing for interviews. With code
reading in place, also engineers and architects who need to understand systems that already exist.

**What stays true in every phase**

- Useful without AI. The core gives the same answer for the same input and can explain it.
- Nothing is guessed. What cannot be read from the code or matched is listed as such.
- Vendor-neutral. A design says "event stream", not a product name.
- Your designs and code stay on your computer unless you choose to share them.
- Simulations are estimates for comparing designs, not predictions for production.

## The phases

| Phase | What it gives you | Status |
|---|---|---|
| **1. Design and simulate** | Draw and check architectures; simulate load, failures, retries, cost, and availability; templates, challenges, and share links | Done |
| **2. Understand code** | Python and Java repositories, docker-compose, Kubernetes, and Terraform become diagrams; APIs, jobs, and events are traced across services; several repositories form one project | Done |
| **4. Deep code view** | Zoom from the whole system into a service, its classes, and its methods; sequence diagrams; see what a change affects. [Plan](../PHASE_4_DEEP_CODE_INTELLIGENCE_AND_LLD_SCOPE.md) | Zoom and sequence diagrams built, being tested; change impact later |
| **3. AI assistance** | Generate, explain, review, and improve designs. The AI proposes changes, the same checks as for your own edits apply, and you approve them. You bring your own API key | After the deep code view |

**Ideas without a date:** more languages, traffic shapes and autoscaling, simulating a whole
project, splitting a hand-drawn design into services, Mermaid and C4 import and export, accounts
and sync. The full list is in the [master checklist](../ARTIMUS_MASTER_CHECKLIST.md), §34.8.

---

*The rest of this page is for people working on the code.*

## AI-readiness interface boundaries (§13) — status

Phase 3 AI must act only through these interfaces, passing the **same domain
validation as user edits**. Current state of each seam:

| Interface | Status | Where / what's needed |
|---|---|---|
| **Validation** | ✅ Clean seam | `validateAalDocument` (structured issues). |
| **Simulation** | ✅ Clean seam | `simulateWorkload`, `applyFaults`, `computeLoadSweep` (deterministic, machine-readable). |
| **Query** (topology/components/config) | ✅ Implicit | The AAL document *is* the structured query surface; read it directly. |
| **Command** (validated add/update/connect/disconnect/remove) | ✅ Clean seam (M8) | `applyCommand(doc, cmd) → { ok, doc, issues }` in `@artimus/aal-spec` (+ `batch`); the editor edits only through it. See `docs/aal/COMMANDS.md`. |
| **Explanation** (metric definitions, assumptions, evidence) | ✅ Clean seam (M8) | `METRIC_DEFINITIONS`, `MODEL_ASSUMPTIONS`, `explainComponent` in the engine; Simulate drill-down **Why**. |
| **Version/diff** | ✅ Clean seam (M8) | Snapshots + `diffDocuments` (`docs/aal/DIFF.md`); Snapshots panel **Compare**. |

## Not built yet, on purpose

- **Cloud backend** (FastAPI and Postgres): reserved behind `ArtimusRepository`, so the app does not change when it arrives.

The milestone plan, M8 to M13, is in `ARTIMUS_MASTER_CHECKLIST.md`, Part M.
