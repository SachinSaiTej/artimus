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

## What comes next

In this order. AI is last.

| Step | What it adds |
|---|---|
| **1. Safety and quick wins** | Back up and restore everything, a command palette, decision notes on components, a back-of-envelope calculator |
| **2. Realistic simulation** | Several kinds of requests at once, traffic that rises and falls, autoscaling, and suggested fixes that are tried in the simulator first |
| **3. Regions and zones** | Draw them as containers, then lose a whole zone |
| **4. Code insight** | What a change affects, where design and code have drifted apart, and design checks with fixed rules |
| **5. Whole project** | Simulate all services of a project together |
| **6. Sharing and learning** | Mermaid import and export, C4 export, the AAL text beside the diagram, a Features page with a guided live example for each feature |
| **7. Products and clouds** | Choose which product a component is, each with its logo and a line on when to use it, and which cloud it runs on. With the zones and regions of step 3: losing a whole region, and disaster recovery. [Details](#products-and-clouds) |
| **8. Users and authentication** | Sign in, and designs kept with your account. [Details](#users-and-authentication) |
| **Last. AI** | Generate, explain, review, and improve designs in plain language. The AI proposes changes, the same checks as for your own edits apply, and you approve them. Notes about the product, kept with the project, tell it what to design for. You bring your own API key. [What is planned](AI_INTEGRATION.md) |

Steps 1 to 7 are built. Step 8 is next.

### Users and authentication

- **The hint about the Features page is shown once per account**, after the first login, and never again: not
  after a refresh, and not on another computer. Until then, it is shown once per browser.
- **Finished live examples belong to the account** too, instead of the browser.
- **Account and settings** go to the bottom left of the projects page, next to Features.
- Designs are kept with the account and are the same on every computer.
- **An account is optional.** Without one, everything works and stays in the browser, as today.
- **Sign in with Google or GitHub.** No passwords. Our own server does it, with a cookie that page scripts cannot read.
- **At the first sign-in** it offers to copy the designs in this browser to the account. The browser copies stay.
- **Each project says where it is kept**, and can stay in this browser only. Nothing moves to the server unasked.
- **Changed on two computers:** the later save is stopped, with a choice to load the newer one or keep yours as a copy.
- **Settings:** name and photo, sign out, download all my data, delete my account.
- **Server:** FastAPI and PostgreSQL in [`services/api`](../services/api/README.md), on your own computer with one
  Docker Compose command. Going online is a separate step, and so are teams and shared projects.

Order: server and database (built), signing in (built, with the hint, finished examples, signing out, and
deleting the account), then saving to the account.

### Products and clouds

- **Choose while placing.** Adding a component offers its products: Kafka or RabbitMQ for messaging,
  MySQL or PostgreSQL for a relational database, and so on. "Not decided" is always possible, and the
  choice can be changed later.
- **Logos.** The box shows the logo of the cloud service the component runs as, such as Amazon RDS. AWS,
  Google Cloud, and Azure allow that in architecture diagrams. Most product owners, such as those of
  Kafka, PostgreSQL, and Redis, ask for permission first, so these appear by name with the neutral icon.
- **When to choose which.** One or two lines per product, shown next to the choice. For example:
  - *Kafka:* many consumers read the same events, or events must be replayed later. High volume.
  - *RabbitMQ:* jobs handed to workers, with routing and per-message retries. Simpler to run.
- **Clouds.** AWS, Google Cloud, and Azure, with the name of the matching service in each.
- **Regions.** Several regions, losing a whole one, a standby copy in another, how long the switch takes,
  and how much data is lost.
- **From code.** Products that reading code already recognises are filled in.

The type stays neutral and the product is a choice on top, so changing the product never breaks a design.

## Ideas for later

Not planned, only written down so that they are not forgotten.

- Reading more languages, Helm, and Kustomize.
- Real latency from OpenTelemetry traces.
- Splitting a hand-drawn design into services, with classes of its own.
