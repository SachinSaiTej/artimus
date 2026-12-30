# Artimus: Vision

> **A flight simulator for system design: Design it. Load it. Break it. Explain it.**

## Why Artimus exists

A system design usually ends as a drawing. A drawing cannot say whether the system survives a
busy day, what fails when a database goes down, or whether the code still looks like that a year
later. Artimus turns the drawing into something you can test before you build it, and connects it
to the real code once it exists.

**Who it is for:** first, people learning system design or preparing for interviews. With code
reading in place, also engineers and architects who need to understand systems that already exist.

**What stays true**

- Useful without AI. The core gives the same answer for the same input and can explain it.
- Nothing is guessed. What cannot be read from the code or matched is listed as such.
- Vendor-neutral. A design says "event stream", not a product name.
- Your designs and code stay on your computer unless you choose to share them.
- Simulations are estimates for comparing designs, not predictions for production.

## What it does

| | |
|---|---|
| **Design and simulate** | Draw and check architectures; simulate load, failures, retries, cost, and availability; templates, challenges, and share links |
| **Understand code** | Python and Java repositories, docker-compose, Kubernetes, and Terraform become diagrams; APIs, jobs, and events are traced across services; several repositories form one project |
| **Look inside** | Zoom from the whole system into a service, its classes, and its methods; see the calls behind an API in order |

All of this works today. [Every feature](FEATURES.md) · [Requirements](PRD.md)

## Last step: AI

Generate, explain, review, and improve designs in plain language. The AI proposes changes, the same
checks as for your own edits apply, and you approve them. You bring your own API key.
[What is planned](AI_INTEGRATION.md)

## Ideas

Not planned, only written down so that they are not forgotten.

- **Code:** more languages; Helm and Kustomize; what a change affects; where design and code have
  drifted apart; real latency from OpenTelemetry traces.
- **Simulation:** a whole project at once; traffic that rises and falls; autoscaling; several regions.
- **Editor:** regions and zones as containers; the AAL text beside the diagram; a command palette;
  decision notes on components; splitting a hand-drawn design into services, with classes of its own.
- **Learning:** a back-of-envelope calculator; guided walkthroughs.
- **Sharing:** Mermaid and C4 import and export; accounts and sync.
