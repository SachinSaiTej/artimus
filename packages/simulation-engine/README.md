# @artimus/simulation-engine

Deterministic **discrete-event simulation** of request/event flow over an AAL
architecture: capacity, processing latency, basic queueing, saturation →
throughput, latency (avg/percentiles), error/drop rate, utilization, bottlenecks.

- Fixed-seed reproducibility (same input + seed ⇒ equivalent results).
- Pure domain module — **no API/UI coupling**.
- **Educational/design approximation, not production prediction.** Assumptions and
  limitations are documented alongside the model.

Status: **placeholder** — Milestone 4. Language (TS shared package vs Python)
confirmed when M4 starts; spec default is Python.
