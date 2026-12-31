# Artimus: Current Features

A snapshot of what the application does today. All features are **local-first**
(browser IndexedDB, or your account), and **no AI**. A server is only needed for the optional account.

## Workspace management (Dashboard)

- Projects: create, rename, duplicate, archive / unarchive, show-archived toggle.
- Architectures within a project: create (blank), open, rename, delete.
- **Load sample** — one click seeds a realistic e-commerce checkout model.
- **Auto-layout** (canvas, top right) — ELK layered layout, left to right along
  connections, no overlaps; one undo step. ELK loads on first click.
- **Templates** — "New from template" gallery with six example systems (e-commerce
  platform, URL shortener, social feed, ride-hailing, video streaming, order
  management). Each ships with a peak-traffic scenario that runs unsaturated, so
  Simulate works immediately. Copies live in `examples/templates/`.
- **Import** an AAL `.json` file (validated). The editor's **Export** menu offers:
  - **AAL JSON** — `<system-name>.aal.json`, the current document *including
    unsaved edits* and live node positions. Re-imports losslessly.
  - **PNG / SVG image** — the *whole* diagram (not just the visible viewport) with
    whatever overlay is on screen: simulation heat, faults, compare tints, SPOF
    tags. PNG is 2× (scaled down for very large diagrams); `html-to-image` is
    loaded only when you export an image.
- **Back up**: every project (archived too), design, snapshot, saved run, and project arrangement in one
  `.json` file. The folders used for VS Code links are not in it.
- **Restore**: shows what a backup holds before anything is added. Missing projects come back as they were,
  identical ones are skipped, and changed ones can be added as copies. Nothing you have is replaced. A
  damaged file adds nothing, and the message says what is wrong.
- **Command palette** (⌘/Ctrl+K, on every page): run an action, add or go to a component, show the path of
  an API or job, or open any other design or project. Unsaved changes are saved before leaving.
- Cards show component/connection counts and last-updated time.
- Empty/error states throughout.

## Workspace: snapshots (version history)

- Capture the current architecture as a named, immutable **snapshot** from the
  editor's Snapshots drawer.
- Browse snapshot history (newest first) and **restore** any one — restore
  reloads the document and resets undo history; the snapshot itself is untouched.

## Architecture modeling (Visual editor)

- React Flow canvas with an **iconed, searchable palette** of component types
  (grouped by category; filter by label/type/category).
- **Drag-to-add**, move, multi-select, **duplicate** (⌘/Ctrl+D or toolbar),
  delete (keyboard + toolbar).
- **Connect** components; edge styling encodes connection type (synchronous =
  solid, asynchronous = dashed+animated, replication = dotted).
- **Properties inspector** for the selected component/connection: name, config
  (capacity, latency, calls-per-request, etc.).
- **Live validation** with per-node error rings and a top-bar error/warning
  badge (powered by the AAL Zod schema + semantic rules).
- **Decision notes**: why a component is there, what else you considered, and what it costs you. A mark on
  the box shows which components have one.
- **Regions and zones**: boxes that components are dragged into, with zones inside regions. Dragging a box
  by its name moves everything in it. See [Regions and zones](#regions-and-zones).
- **Undo / redo** (100-step history), one user action per step.
- **Explicit Save** with `idle → dirty → saving → saved` status; deep-linkable
  via hash route so refresh restores the open architecture.

## Architecture language (AAL)

- Canonical vendor-neutral JSON: `system`, `components`, `connections`,
  `groups`, `scenarios`, `metadata`, `requestTypes`, `network`, `cloud`, `aalVersion` (1.5; older 1.x files still open).
- 19-type **component catalogue** with `defaultConfig` (capacity/latency) and a
  `simulationBehavior` (source / router / compute / datastore / queue / stream /
  group).
- Zod schema, validation, parse/serialize, JSON Schema export. Full docs in
  `docs/aal/`; tutorial in `LEARNME.md`.

## Reading code (`ingest`)

- `npm run ingest -- <dir> -o out.aal.json` turns a repository into an AAL
  document (read-only; never runs repo code; never copies env values; no AI).
- **Python and Java source:** services, APIs, databases, queues, outside systems,
  the calls between them, and the path of every API across services.
- docker-compose, Kubernetes manifests, and Terraform (AWS + common GCP/Azure). Typed by a data-driven
  rule table, with provenance (`metadata.source`: file, line, confidence,
  evidence) on every entity, shown in the Inspector. See `docs/ingest/INGEST.md`.
- **API paths in the editor:** the **APIs** button lists every API found in the code.
  Selecting one enlarges the components on its path, highlights their connections,
  dims the rest, and lists each step with file and line, plus anything that could
  not be followed. Esc or empty canvas resets. View only: never an edit.
- **Jobs in the editor:** the **Jobs** button lists every scheduled job with its timing and a
  one-line summary of what it does. Selecting one shows its path, what it is for, and each
  step with its database query, function, file, and line. API steps show queries too.
- **APIs** and **Jobs** only appear for designs made from code, never for hand-drawn ones.
- **One project, many services:** choose several files in **Import JSON** and all are added to
  the open project. If one file is broken, nothing is added.
- **Project view** (**Open project**, from two architectures up): all services in one picture,
  worked out from the services each time. Kafka is drawn as its topics. Click an API or job to
  follow it across services, a topic to see who publishes and consumes it, a service for its
  details and an **Open** button. Each service has its own colour, and so does everything it sends:
  its topics, messages, and calls. Boxes can be moved; designs are edited inside a service.
- **Selected services:** tick the services to look at; **Show who else they talk to** adds the
  others as faded names.
- **Not connected:** topics match by exact name, API calls by service name and path. Whatever
  does not match is listed, never guessed, and can be linked to a service by hand.
- **Neighbours:** inside a service, the project's other services stand around it by name, with
  what they consume, publish, or call. Click one to open it. They are never saved or exported as JSON.
- **Import a service again:** for diagrams made from code, choose to update the existing one (a
  snapshot is taken first and manual edits are kept) or keep both.
- **Sample project:** the retail shop, six services, in one click from **Templates**.
- `--merge previous.aal.json` re-ingests into a hand-edited document: your edits
  win, new services are added, vanished ones are marked STALE (never deleted).

## Realistic simulation

- **Request types**: kinds of requests with a share of the traffic and a path of their own, such as
  90% "View product" and 10% "Place order". Choose the path by ticking connections, or take an API read
  from the code. Selecting a type shows its path on the diagram, and results are listed per type. They
  belong to the design: saved, exported, and undone with it.
- **Changing traffic** (Stochastic): steady, a sudden spike, or a day with quiet and busy hours, up to a
  peak you choose. Components are judged by their busiest 5 seconds.
- **Autoscaling** per component: minimum and maximum copies, the load that adds one, and how long a new
  one takes to start. A chart shows the copies running over time, and cost follows the average traffic.
- **How do I fix this?** appears when something is overloaded, running hot, or failing. It tries more
  copies, autoscaling, a cache, a circuit breaker, and more in the simulator, and shows up to three that
  helped, with before, after, and cost. **Apply** is one step you can undo. Not in challenges.

## Simulation (analytical engine)

- **Deterministic** steady-state model — same inputs → same result.
- **Flow propagation**: fan-out replicates load, fan-in sums it,
  `callsPerRequest` scales it; async/replication decouple paths.
- **M/M/1 queueing** per component: ρ = λ/μ, response time Rc = S/(1−ρ),
  overload at ρ ≥ 1.
- Outputs: per-component **utilization, latency, throughput, status**; system
  **end-to-end latency** (slowest synchronous path), **throughput**,
  **bottlenecks**, **saturation**.
- **Canvas overlay** colors nodes by utilization with a ρ badge.
- **Load-sweep chart**: throughput vs arrival rate with the saturation point.
- **Baseline comparison**: deltas against a prior run.

## Simulation (stochastic engine)

- **Analytical | Stochastic** toggle in the Simulate panel. Stochastic is a seeded,
  request-level discrete-event simulation run in a Web Worker on **Run**.
- Shows **p50/p95/p99** latency, **error rate**, **dropped** requests (bounded
  `queueCapacity`), **timed-out** calls (connection `timeoutMs`), and per-second
  charts of latency, throughput, errors and queue depth.
- **Timed failures**: give a failure a start time and duration to watch the
  system degrade and recover; the window is shaded on every chart.
- Duration and seed inputs; same seed ⇒ identical run; an "Inputs changed" note
  when the shown run is out of date. Saving a scenario in stochastic mode stores
  its seed and duration.
- Model and how it differs from analytical: `docs/simulation/SIMULATION_MODEL.md`.
- **Scenarios**: save the current workload + faults as a named scenario on the
  AAL document (exports/imports with it); apply or delete.
- **Run history**: persist each run's config + summary; re-apply a past run's
  configuration, delete, or clear. Stored via the repository seam.
- Dev CLI:
  `npm run simulate --workspace packages/simulation-engine -- <path> [entry] [rate]`.

## Calculator

- From users per day to average and peak requests, reads and writes, storage, outgoing traffic, and servers,
  with every sum shown. One click simulates the peak. Your numbers stay until you leave the design.

## Regions and zones

- **Several zones at once**: a component is drawn once. Tick the zones it runs in, and its replicas are
  spread over them; the box says "3 zones".
- **Lose a zone** or **lose a region**: the copies there are gone, and the rest take the load. In Stochastic
  mode with a start and an end, to see it recover.
- **Distance**: calls between zones and between regions take longer, 1 ms and 60 ms unless you change it.
- Auto-layout keeps components in their boxes. Images, share links, snapshots, and backups include them.
- Designs without regions or zones give the same numbers as before. Challenges do not use them.

## Products and clouds

- **Products**: 42 of them, each with a line on when to choose it. Open a component's arrow in the palette
  and drag the product, search for its name, or choose it later in the component's settings. "Not decided"
  is always possible.
- A product changes the **name, the logo, and the advice**, never capacity, speed, or price.
- **From code**: products that reading code recognises, such as `postgres:16`, are filled in. Your own
  choice counts first. **Compare with the code** says when the two differ.
- **Cloud**: AWS, Google Cloud, or Azure for the whole design (click an empty spot on the canvas), and
  another one per region. Components then show the service's name and official icon, such as Amazon MSK for
  Kafka. It says so when a cloud has no such service. The icons' terms are in
  [`public/clouds/NOTICE.md`](../apps/web/public/clouds/NOTICE.md).
- **Standby copy**: a component in one region can have a copy waiting in another, with the time switching
  takes and how far its data is behind. After losing the region, **Disaster recovery** shows how long the
  design is down and how many seconds of data are lost. Stochastic mode shows the switch as it happens.
- Cost estimates stay AWS prices and say so. A standby copy costs as much again.
- Share links keep the product you chose, but not one read from code. C4 export names products too.

## Failure injection

- Faults modeled as **AAL document transformations**, then the unchanged engine
  runs on the degraded document.
- Kinds: **component outage**, **connection outage**, **capacity degradation**
  (`remainingFraction`), **latency increase** (`factor` ×, `addMs` +), **lose a zone**, **lose a region**.
- Canvas overlay: outaged = dimmed + red dashed + **DOWN**; **impacted** nodes
  (diffed healthy-vs-degraded) get an amber border.
- Panel compares **degraded vs healthy**. When requests need something that is down, it says **Failing** in Analytical mode, with the share of requests that fail and what is down. Stochastic mode counts them as errors.

## Account (optional)

- **Sign in** with Google or GitHub, at the bottom left of the projects page. It is offered when the
  [server](../services/api/README.md) is running and has values for at least one of them.
- The account remembers finished live examples, and that the hint about them was shown, on every computer.
- **Projects are kept in one of two places:** "My account", the same on every computer, or "This browser". The
  list shows them apart, each with its own **+**, and an open project says where it is kept.
- **At the first sign-in** it offers to copy the projects in this browser to the account. The browser copies
  stay. Projects made from code are not ticked, because they describe that code.
- **Copy to my account** and **Copy to this browser** copy a project at any time, with its snapshots and saved runs.
- **Changed on two computers:** the later save is stopped. Load the newer one, keep yours as a copy, or decide later.
- **When the account cannot be reached**, the design stays open with your changes until you save again or leave
  without saving. Projects in this browser keep working.
- **Settings:** name and photo, sign out, download all my data, delete the account. The download can be restored like a backup.
- **Delete project…** deletes a project with its designs, in either place.

## Jobs, resilience, cost, challenges, sharing

- **Scheduled jobs**: `ingest` finds scheduled jobs and background loops in Python,
  Java, Kubernetes, and EventBridge, and shows how often each runs.
- **Retries, circuit breakers, optional dependencies** per connection, in both modes.
- **Cost**: estimated dollars per month, in total and per component, from rounded AWS
  list prices. For comparing designs, not predicting a bill. A price can be entered.
- **Challenges**: six briefs that start from a Client only and are graded on required
  parts, load, p99, errors, availability, and cost, with a reason for each failure.
- **Share links**: a read-only copy of the design inside the link itself, no server.
  Code locations, queries, and decision notes are left out unless asked for. The visitor can simulate it and save a copy.

## Code view

For designs made from Python or Java code. View-only, no AI.

- **Zoom in**: double-click a service to see its classes by role (entry points, business logic,
  data access, outside calls, other), then a class, then a method. Python files without classes
  are shown as one box with their functions.
- **Zoom out**: Back, breadcrumbs, or Esc, to the same place. The camera flies into the box you open
  and back out to it, unless your system is set to reduce motion. Each level has its own address.
- **Class view**: methods, callers, callees, what it extends or implements. Several possible
  implementations are marked "one of"; calls that cannot be followed are listed.
- **Calls in order**: a sequence diagram for an API or job, across the services of a project. It is
  read from the code, so every branch is shown.
- **Hidden at first**: getters, setters, data classes, and configuration.
- **Open in VS Code**: line numbers are links once the folder of the code is set. The folder is
  saved only in the browser.
- The code map is part of the `.aal.json` and never part of a share link.

## Code insight

- **What a change affects**: pick a component, a class, or a method and see every API, message handler,
  job, and service that depends on it, on the diagram and as a list, also across the services of a
  project. What uses it is kept apart from what only notices later, through messages. Calls that could
  not be followed are named. In a design drawn by hand it follows the connections.
- **Compare with the code**: open a file `ingest` just wrote and see what is only in the code, only in
  the design, or different. Each difference is accepted on its own and can be undone. Names, positions,
  and default numbers are not compared. A design drawn by hand is matched by name.
- **Design checks**: fixed rules, shown below the properties: one copy of a database, all copies in one
  zone, a shared database, clients that reach a database, a call without a timeout, and retries on top of
  retries. They never block, and each can be dismissed with a reason, which is saved in the design and
  left out of share links unless decision notes are shared. Not in challenges.

## Whole-project simulation

- **All services together**: in the project view, choose the APIs traffic enters through and how much.
  Every service shows its load, and every topic its messages per second.
- **Take a service down**: callers that need its answer fail, and messages meant for it pile up.
- **How often each message is sent**: the code shows every outcome, so rare ones, such as a failed
  payment, can be lowered.
- Shows when the caller has its answer, and when everything the request set off is done.
- Default numbers are marked. The designs themselves are only read. [How it is worked out](simulation/SIMULATION_MODEL.md#whole-project)

## Sharing and learning

- **Mermaid export**: a flowchart with the names, connections, regions, and zones, for GitHub, Notion, or
  any Markdown page. Imported again, it keeps every type.
- **Mermaid import** (**Import Mermaid** on the dashboard): paste a flowchart or open a file. A flowchart
  has no component types, so each one is guessed from its name and shape. You see every guess with its
  reason, and can change it, before the design is created. Lines that were not understood are listed.
- **C4 export** as Structurizr DSL, with a context and a container view. Clients become people, and
  outside systems stay outside. It cannot be imported again.
- **AAL text beside the diagram** (the **{ }** button): edit the text and the diagram follows, as steps you
  can undo. While the text has a mistake, the reason is shown and the diagram does not change. API paths and
  classes read from code are left out of the text and kept. Read-only in share links.

## Features page and live examples

- **Features** (bottom left of the projects page) lists what Artimus can do. **Live example** opens a new tab
  and guides you through that one feature: it lights up what to click, says what to do, and goes on once you
  have done it. Steps that only explain have **Next**. You can always go **Back** or **Skip**.
- **27 live examples**, most of them on the retail shop: the first steps, designing, simulating, understanding code,
  the whole project, and sharing.
- **A practice copy.** Each example has its own copy, which never appears in your projects. Refreshing the
  tab starts it again.
- **Finished examples get a tick**, kept in this browser.
- **New here?** On the first visit, a small hint points at Features. It is shown once and does not come back.
- Features that need your own files or terminal, such as reading your own repository, are explained without an example.

## Platform / quality

- Monorepo (npm workspaces): `apps/web`, `packages/aal-spec`,
  `packages/simulation-engine`.
- Unit tests in all three packages, Playwright e2e smoke tests, typecheck, and an
  architecture-boundary check — all via `npm run verify`.
- Static SPA build; Vercel deploy config (`vercel.json`).
- `SECURITY.md` + `docs/performance/PERFORMANCE_BASELINE.md`.

## Not built yet (deferred, by design)

- Cloud backend (FastAPI + Postgres) — seam reserved (`ArtimusRepository`).
- What comes next, and in which order: `docs/VISION.md`. AI is last: `docs/AI_INTEGRATION.md`.
- Catalogue capacity/latency accuracy pass from vendor docs.
