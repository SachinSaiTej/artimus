# Artimus — Manual Test Guide

What to test, exactly, to confirm Artimus works end to end. Automated tests
already guard the units; this is the human acceptance pass.

## Setup

```bash
npm install
npm run dev
```

Open **http://127.0.0.1:5173** — use `127.0.0.1`, not `localhost` (Vite binds
IPv4; `localhost` may resolve to IPv6 and refuse the connection).

> Data lives in the browser's IndexedDB per origin. To start clean, clear site
> data for the origin (DevTools → Application → Storage).

## 1. Dashboard & projects

1. On first load you land on the dashboard. **Create a project** (＋ next to
   "Projects"), name it, press Enter.
2. Rename it (pencil), **duplicate** it (copy), **archive** it, toggle "Show
   archived", **unarchive**. Expect each to reflect immediately.
3. Select a project with no architectures → expect the empty state with a
   **"Load sample architecture"** button.

## 2. Load the sample (fastest path to a populated model)

1. Click **Load sample** (header) or the empty-state button.
2. Expect to be routed into the editor with the **E-commerce Checkout** model:
   9 components, 9 connections, laid out and connected.

## 3. Editor — build & edit

1. **Drag** a component type from the left palette onto the canvas → a node
   appears with its icon + category. Type in the palette **search box** → the
   list filters by name/type/category; clearing it restores all groups.
1a. **Duplicate**: select one or more nodes → press **⌘/Ctrl+D** (or the canvas
   "Duplicate" button) → copies appear offset, with unique names.
2. **Connect** two nodes by dragging from a node's right handle to another's
   left handle → an edge appears (style varies by connection type: solid sync,
   dashed async, dotted replication).
3. **Select** a node/edge → the **Inspector** (right) shows its properties; edit
   name / config (capacity, latency, calls-per-request) and see it apply.
4. **Delete**: select + press Delete/Backspace, or use the toolbar delete button.
5. **Undo / redo** (top bar) across add / move / connect / delete / edit —
   expect each action to be one step.
6. **Live validation**: create an invalid state (e.g. a dangling connection or a
   duplicate name) → the node shows a red ring and the top-bar badge shows the
   error count.

## 4. Save & reload (persistence)

1. Click **Save** → state goes `dirty → saving → saved`.
2. **Reload the page** → the editor restores the same architecture (hash route).
3. Go **Back** to the dashboard → the architecture card shows the updated
   component/connection counts and "updated" time.
4. Reopen it → identical to what you saved.

## 4a. Snapshots (version history)

1. Click **Snapshots** (top bar) → the drawer opens.
2. **Capture** with a label → it appears in the list with its component count + time.
3. Make a change (add/delete a component), then **Restore** the snapshot →
   the canvas reverts to the captured state; the snapshot stays in the list.

## 5. Import / export

1. From the dashboard, **Import JSON** → pick
   `examples/ecommerce-checkout.aal.json` → opens as a new architecture.
2. Import a **malformed** JSON file → expect a surfaced error, no partial import.
3. In the editor, make an unsaved change → **Export** (top bar) → a
   `<system-name>.aal.json` downloads containing that change. Back on the
   dashboard, **Import JSON** that file → it opens identically.

## 6. Simulate

1. In the editor, switch the top-bar toggle to **Simulate**.
2. An **entry** and a default **workload rate** (1,000 rps) are pre-filled.
   Adjust the rate.
3. Expect:
   - **Canvas overlay**: each node tinted by utilization (green/amber/red) with a
     ρ badge.
   - **Summary**: throughput, end-to-end latency, bottleneck, saturation.
   - **Component list**: per-component arrival rate, utilization, latency, status.
   - **Load-sweep chart**: throughput vs arrival rate, with the saturation point.
4. Push the rate up until a component saturates (ρ ≥ 1) → it turns red and is
   flagged as the bottleneck.
5. **Baseline compare**: run, change the rate, run again → deltas shown "vs
   baseline".

## 7. Failure injection

1. In Simulate mode, open the **Faults** editor.
2. Add a **component outage** on a mid-graph service → that node renders
   **dimmed + red dashed + DOWN**; dependent nodes get an **amber** (impacted)
   border; downstream load/latency change.
3. Try **connection outage**, **capacity degradation** (e.g. ×0.5), and
   **latency increase** (+ms / ×factor).
4. Expect the comparison to switch to **"vs healthy"** so you see the fault's
   impact against the undegraded run.
5. **Clear faults** → returns to the healthy run.

## 8. Scenarios & run history

1. In Simulate mode, set a workload (and optionally faults), then under
   **Scenarios** click **Save current**, name it → it appears in the list.
2. Change the rate, then **apply** the saved scenario → entry/rate/faults reload
   and the sim re-runs. **Save** the architecture, reload the page, reopen → the
   scenario persists (it's stored on the AAL document; it also survives
   export/import).
3. Under **Run history**, click **Save run** → the current run (rps, latency,
   saturation, fault count) is recorded. Apply a past run to reload its config;
   delete one; **Clear** all. Reload the page → saved runs persist.

## Pass criteria

- The full loop **create → load sample → edit → validate → save → reload →
  simulate → inject fault → compare** works without console errors.
- `npm run verify` is green (typecheck + unit tests in all three packages).
- `npm run build` succeeds and `npm run preview` serves a working app.

## E2E smoke tests (Playwright)

The flows below run against the **production build** (`vite preview` on
`127.0.0.1:4173`), each in a fresh browser context (empty IndexedDB):

1. Load sample → editor shows all 9 components / 9 connections.
2. Palette drag-and-drop → connect → Save → reload → change persisted.
3. Simulate → Run → metrics render.
4. Component outage on Orders DB → node shows **DOWN**.
5. Import: malformed JSON rejected with "Import failed"; valid AAL opens.
6. Export: unsaved edit → Export downloads it → re-import opens it intact.
7. Command layer: deleting a scenario's entry component is refused with a
   banner; nothing changes; a valid delete still works.
8. Inspector rename + capacity edit undo one step at a time.
9. Snapshot → rename → Compare lists the change and rings the node amber.
10. Simulate → select Orders DB → Why / Load comes from / Calculation; metric definitions on hover.
11. Availability card lists SPOFs; setting Replicas = 3 on Orders Service removes its SPOF and raises availability.
12. Replicas = 0 is refused with a banner.
13. Templates gallery → URL Shortener opens with 9 components and simulates.
14. Simulate → Export PNG and SVG: valid files containing every component, no error banner.
15. Stochastic mode (URL Shortener): results, percentiles, charts; same seed reproduces; new seed changes it.
16. Stochastic timed outage (Redirect Service @8s for 4s): error chart, ~15–30% error rate, not 100%.
17. Auto-layout rearranges the sample with no overlapping nodes; one Undo restores it.
18. Ingest → change source → merge → import: STALE tag, INGEST_STALE warning, provenance card (file:line, detector · confidence, evidence).
19. APIs → select one: path components enlarged, others dimmed, steps with file:line; Esc and empty canvas reset; nothing marked unsaved.

```bash
npx playwright install chromium   # once (from apps/web)
npm run build && npm run e2e      # from repo root
```

Specs: `apps/web/e2e/`. HTML5 drag-and-drop is driven by dispatching real
`dragstart/dragover/drop` events (`dragPaletteItemToCanvas`) — Playwright's
`dragTo` hangs on native DnD. CI runs the suite after the build and uploads
the report + traces on failure.

## Reading code, and editor extras

**Code to architecture**

1. `npm run ingest -- packages/ingest/fixtures/code/shop -o shop.aal.json`, then
   **Import JSON** on the dashboard. Expect 8 components and `Valid`.
2. Click **APIs** in the top bar, then `POST /api/orders`. The path goes through
   orders, payments, both databases, kafka, notifications, and the mail server.
3. Select `GET /api/orders/{order_id}`. Three components stand out, five dim. Esc
   resets; so does clicking empty canvas.
4. Ingest a Python or Java project **you know well** and compare: missing
   services, wrong connections, wrong API paths. This is the test that matters most.
5. Rename and move a component, export JSON, then ingest again with
   `--merge <that file>`. Your changes stay.

**Editor and simulation**

6. In Simulate, save a scenario, then try to delete the component it starts from:
   a red banner refuses it.
7. Rename a component, change its capacity, Undo twice: one step at a time.
8. Snapshots → Capture, edit something, **Compare**: the change is listed and ringed.
9. Open a template, **Auto-layout**, Undo.
10. Simulate → Run, select a component: **Why**, load sources, calculation. Check
    the Availability card and SPOF tags.
11. Switch to stochastic mode, Run twice with the same seed: identical results.
    Add a timed outage: errors appear only around it.
12. Export PNG and SVG.

## Jobs, resilience, cost, challenges, and share links

**Scheduled jobs**

1. `npm run ingest -- packages/ingest/fixtures/code/jobs -o jobs.aal.json`, then
   **Import JSON**. Expect 4 jobs. Select the timers component: **Runs on a schedule**
   lists each with its timing. **Jobs** lists them too.
2. Ingest a project of your own that has scheduled jobs and compare.

**Retries and circuit breakers**

3. Import `examples/retry-storm.aal.json`. Simulate → Stochastic → **Apply** the
   scenario → **Run**. Errors stay high (about 80%) long after the outage ends.
4. Edit → select the Checkout API → Payments connection → tick **Circuit breaker**.
   Run again: errors drop to about 12%. The purple bands show when it was open.
5. Tick **Optional** as well and run: no errors, some answers without payments.

**Cost**

6. Open the URL Shortener template → Simulate → Run. **Estimated cost** is about
   $22,732 a month. Open **Cost per component**.
7. Edit → enter a **Price** on a component. The total follows.

**Challenges**

8. Dashboard → **Challenges** → Order Management System → **Check my design**. It says
   the Client is not connected.
9. Build a design and check it again. Read the reasons and fix them until it passes.
10. **Open a sample solution** → check it: passed. Go back: your own design is still there.

**Share links**

11. Open any design → **Share** → **Copy link**. Open it in a private window: you can
    look and simulate, but not change anything.
12. **Save a copy**: it opens as your own, in the project "Shared with me".

## Job details

Diagrams made before this change have no queries: run `ingest` again.

1. `npm run ingest -- packages/ingest/fixtures/code/jobs -o ~/Desktop/jobs.aal.json`, then
   **Import JSON**. The top bar shows **APIs 3** (two APIs and the queued task) and **Jobs 4**.
2. Click **Jobs**. Each job shows its timing and what it does, such as
   "Calls api.exchange-rates.io · Writes to rates".
3. Click `delete_old_reports`: its purpose, the `delete from reports …` query, and the function
   and line it comes from. Its path lights up on the canvas.
4. Click **APIs** → `GET /reports`: the query shows there too.
5. Ingest a project of your own with scheduled jobs. Compare the queries with the code, and check
   that no real values (names, emails, keys) appear in them.
6. **Share** → open the link in a private window → **Jobs**: no queries, unless you ticked the box.

## Many services in one project

Uses the sample shop in `examples/from-code/retail-shop`: six services, one file each.

1. Open a project → **Import JSON** → select all six files. Six architectures appear in that project.
2. Open `order-service` → **APIs** → `POST /api/orders`: catalog-service, its own database, then Kafka.
3. Click `consume payment.failed`: Kafka lights up as the start of the path.
4. Open `fulfillment-service` → **Jobs** → `dispatch_pending`.
5. Open any template: no **APIs** or **Jobs** buttons.

### Project view

1. **Templates** → **Retail shop (whole project)**. Six services and nine Kafka topics appear.
2. On the right, click `POST /api/orders`: the path lights up across services, step by step. Esc resets it.
3. Click the topic `order.placed`: who publishes it, who consumes it, and where in the code.
4. **None**, then tick order, inventory, and payment. Then tick **Show who else they talk to**.
5. Open the arrow on a service box to see its databases. Move a box, reload: it stays. **Arrange** resets it.
6. Under **Not connected**, link `carrier` to any service, then **Undo**.
7. Click `order-service` → **Open this service**. The faded boxes are its neighbours; click one to open it.
8. Back in **Projects**, import `order-service.aal.json` again: **Update it** or **Keep both**.
9. A project with one hand-drawn design has no **Open project** button.

## Zoom into the code

Projects opened before this change have no code map. Start from a new one:
**Templates** → **Retail shop (whole project)**.

**Zoom**

1. Double-click `order-service`. The camera flies into the box, and its classes appear by role: entry points, business logic, data access, outside calls.
2. Double-click `OrderService`, then click `place(request)`: what it calls, in order, and who calls it.
3. Press Esc until you are back in the project. The camera flies back out to the same box; nothing has moved.
4. Go in again and reload the page: you are at the same level. The browser's Back button works too.
5. Tick **Show data classes, getters, and config**: more boxes appear.
6. In `order-service`, click the magnifier on `catalog-service`: a Python service, with files as boxes.

**Calls in order**

7. In the project, click `POST /api/orders` → **Show calls in order**. Scroll down: calls that are
   off to the side are named at the edge; click one to go there.
8. Click a call: the file and line it comes from.

**VS Code**

9. **Set the folder** (bottom right) to the folder of a service's code. Click a line number: VS Code opens there.

**Your own code**

10. Run `ingest` again on one of your projects and import it. Is a class in the wrong group, or a call missing?
11. Import a file you had before again and choose **Update it**: your edits stay, and zooming works.

**Unchanged**

12. A hand-drawn design has no zoom. A share link does not contain the code map, so it has none either.

## Safety and quick wins

**Backup and restore** (start page)

1. Click **Back up**. A file named `artimus-backup-<date>.json` downloads.
2. Open Artimus in another browser or a private window, click **Restore**, and pick the file. The dialog lists what is in it. Restore: projects, snapshots, and saved runs are all there.
3. Back in your own browser, restore the same file: "There is nothing to restore."
4. Rename a project and restore again: the old one can be added as a copy, and yours stays as it is.
5. Restore an `.aal.json` file: it is refused with an explanation, and nothing is added.

**Command palette**

6. In a design, press ⌘K (Ctrl K) and type part of a component's name, then Enter: it is selected and in view.
7. ⌘K, `add cache`, Enter: a cache appears in the middle.
8. ⌘K and the name of another design: your changes are saved and it opens. Also try it in a project and inside the code view.

**Decision notes**

9. Click a component and fill in **Why this?** on the right. Click elsewhere: the box gets a small notebook mark; hover over it to read the note.
10. Click **Share**: notes are only in the link when you tick the box.

**Calculator**

11. Click an empty spot on the diagram, then **Calculator** (bottom right). Change **Users per day** and check a sum by hand.
12. **Simulate … requests/s** opens Simulate with that rate.

## Realistic simulation

Use the sample design (**Load sample**) and open **Simulate**.

**Request types**

1. Under **Request types**, choose **New, then choose its path**. Name it `View product` and untick `Orders Service → Orders DB` and `Orders Service → Fulfilment Queue`. The diagram shows its path.
2. Add a second one, `Place order`, and set the shares to 90 and 10. The results list both, each with its own latency.
3. Save and reload the page: both are still there. Remove one and press ⌘Z.
4. Open a design made from code: its APIs are offered in the same list.

**Changing traffic and autoscaling**

5. In **Edit**, select `Orders Service` and tick **Autoscaling**. Set **A new copy starts in** to 5.
6. In **Simulate**, choose **Stochastic**, a rate of 500, **Sudden spike**, and a peak of 5. Run: **Requests / sec** shows the spike, and **Copies running** goes up after it starts and down after it ends.
7. Set the start time to 60 and run again: the copies come too late.
8. Try **A day: quiet, busy, quiet**. Save it as a scenario, change everything, and apply the scenario: the traffic is back.

**How do I fix this?**

9. Choose **Analytical** and a rate of 5000. Click **How do I fix this?** and compare before, after, and cost. Do the suggestions make sense to you?
10. **Apply** one: the design changes and the result improves. ⌘Z takes it back in one step.
11. Do the same in **Stochastic** with a failure added. It takes a few seconds, because every fix is a run of its own.

**Unchanged**

12. A design without any of this gives the same numbers as before. Challenges have neither request types nor suggested fixes.

## Regions and zones

Start with a new, empty design.

**Drawing**

1. Drag a **Region** onto the canvas, then two **Zones** into it. Drag a **Service** into the first zone: on the right, **Runs in** has that zone ticked.
2. Drag the service into the other zone, then out of the region: the tick follows. ⌘Z takes back one move at a time.
3. Drag the region by its name: everything in it moves along. Select a zone by its name and pull a corner to resize it.
4. Rename a zone on the right. Delete a zone: what was in it stays, and now runs in the region.

**Several zones**

5. Put a service in a zone and tick the second zone too: it warns that there is only 1 replica. Enter 2 replicas: it says how many copies are in each, and the box shows **2 zones**.
6. Click **Auto-layout**: components stay in their boxes. Save, reload, and export a PNG: the boxes are there.

**Losing one**

7. Connect a client to the service. Open **Simulate** with a rate that loads the service to about 40%. Under **Failures**, choose **Lose a zone** and add it: the zone turns red, and the load on the service doubles.
8. Choose **Lose a region**: the service is **DOWN**.
9. Choose **Stochastic**, remove the failures, and add **Lose a zone** starting at 20 for 15 seconds, with a rate that needs both zones. Run: the queue grows while the zone is gone and empties afterwards.
10. Turn on **Autoscaling** for the service and run again: new copies start in the zone that is left.

**Distance**

11. Put a service in one region and its database in another. The end-to-end latency is 60 ms higher. Select a region by its name and change **Between regions**: the latency follows.

**Unchanged**

12. The sample design gives the same numbers as before. Challenges do not offer regions or zones.

## Code insight

**What a change affects**

1. Open the sample project, click **catalog-service**, then **What does a change affect?**. The list has its own APIs first, then `POST /api/orders` of order-service, which calls it. What only receives a message later is listed below that. The rest of the picture is dimmed.
2. Double-click **order-service**, go into **OrderService**, click `place(request)`, and choose **What does a change affect?**: you are back on the picture, with `POST /api/orders` in the list but not `GET /api/orders/{id}`.
3. Open order-service, select **order-db**, and choose it again: the way to the database lights up. Click an API in the list to see its path. Esc lets go.
4. In a design you drew yourself, select a database: the parts that lead to it are listed.

**Compare with the code**

5. Import `examples/from-code/shop.aal.json`, open it, and delete **orders-db**. With nothing selected, click **Compare with the code** and open the same file: orders-db is **Only in the code**, and nothing has changed yet.
6. Click **Add to the design**: it is back with its connection, and the design matches. ⌘Z takes it back.
7. Add a Cache and connect it to orders: it is **Only in the design**. Change the type of a connection: it is **Different**.

**Design checks**

8. Open the sample design (Load sample) and open **Design checks** at the bottom right. Click a line: it is selected on the diagram.
9. Give **Orders DB** 2 replicas: its warning goes away.
10. Dismiss a warning: it asks for a reason. Save and reload: it is still under **dismissed**, and **Bring back** restores it.
11. Open a challenge: there are no design checks.

## Whole-project simulation

1. Open the sample project and click **Simulate**: 100 requests/s enter at `POST /api/orders`, and every service shows its load.
2. Set the rate to 5000: order-service is **Overloaded**, and not all requests are handled. Set it back to 100.
3. Under **How often each message is sent**, set `payment.failed` to 5: its number on the picture goes down to 5/s.
4. Open a service with the arrow: its parts are listed, with * for default numbers.
5. Take **inventory-service** down: orders are still accepted, `order.placed` piles up, and payment gets no traffic.
6. Take **catalog-service** down too: every request fails, because an order needs the price.
7. Click a service, then **Simulation**: your settings are still there. **Add traffic** adds a second API.
8. Open order-service itself: nothing in it has changed.

## Sharing and learning

**Mermaid and C4**

1. Open the sample design and choose **Export** → **Mermaid flowchart**. Paste the file into a GitHub comment preview or mermaid.live: it is the same design.
2. Back on the dashboard, click **Import Mermaid** and paste the same text: 9 components, and every type is right. Create it.
3. Import `flowchart LR; u((User)) --> o[Orders] --> r[(Redis)]`: Orders is listed first because its type is unclear. Change a type and create the design.
4. Paste a `sequenceDiagram`: it says that only flowcharts can be imported.
5. Choose **Export** → **C4 (Structurizr DSL)** and paste the file into the [Structurizr playground](https://playground.structurizr.com): it draws a context and a container view.

**AAL text**

6. Open a design and click **{ }** at the top. Change a name in the text: the diagram follows. ⌘Z outside the text takes it back.
7. Delete a comma: the problem is shown, and the diagram stays as it was. **Back to the diagram's text** drops your change.
8. Delete a component on the diagram: it disappears from the text.

## Signing in

Needs Docker Desktop running, and the values of Google or GitHub in `.env`.

1. Run `docker compose up --build --detach`, then `npm run dev`. **Sign in** appears at the bottom left.
2. Sign in with GitHub, then sign out and sign in with Google. You come back to the same address, with your
   projects still there, and your name and photo at the bottom left.
3. Refresh: you are still signed in, and the "New here?" hint does not come back.
4. Finish a live example, then sign in from another browser: it is ticked there too, and no hint is shown.
5. Start to sign in and cancel: a message says so, and a refresh removes it.
6. Click your name, **Delete account…**, **Delete my account**: you are signed out, and your projects are still there.
7. Run `docker compose stop` and refresh: no **Sign in**, and everything else works.

## Designs in the account

Signed in as above. A private window with the same account plays the second computer.

1. Before signing in, have a project or two in this browser. Sign in: it offers to copy them. Untick one and copy. The list
   now has **My account** and **This browser**, and the originals are still in the browser. Refresh: it does not ask again.
2. Sign in on the second computer: the project is there. Open the design on both.
3. Rename a component on the second and save. Rename another on the first and save: "Changed somewhere else".
   Choose **Keep mine as a copy**: both designs exist. Do it again and choose **Load the newer one**.
4. Use the **+** next to **This browser**: that project does not appear on the second computer.
5. Open a project and try **Copy to this browser**, **Copy to my account**, and **Delete project…**. Only the one you chose is deleted.
6. Open a design in the account, change it, run `docker compose stop api`, and save: "Not saved", and your change is
   still there. Run `docker compose start api` and save again: "Saved".
7. Click your name, **Download all my data**: a file with everything in the account.
8. Sign out: only the projects of this browser are left. Sign in again: the others are back.

## Failures in Analytical mode

1. Open order-service of the sample project, click **Simulate**, and take order-db down: the results say **Failing** and "Every request fails: order-db is down."
2. Remove the failure, and add request types for both `/api/orders` APIs with shares 100 and 10 at 1000 requests/s: order-db is full, the results say **Saturated**, and latency is ∞.

## Features page and live examples

1. Open Artimus in a private window: at the bottom left, a hint says "New here?". Refresh: it is gone and stays gone.
2. Click **Features**. In **Load and bottlenecks**, click **Live example**: it opens in a new tab.
3. Do what the card says. The part to use is lit up, and the guide goes on by itself once you have done it.
4. Try **Back** and **Skip**. Refresh the tab: the example starts again.
5. Finish it, then look at the Features tab: the example has a tick, and the count went up.
6. Go back to your projects: the practice copy is not among them.
7. Do **Follow an API**, **The whole project**, and **Zoom into the code** the same way, then any others you like.
8. In **Compare with the code**, use the button **Use the example file** on the card.
9. In **Calculator**, the card stays usable while the calculator is open.
10. Click the × on a card: you are back on the Features page.

## Products and clouds

**Products**

1. In a new design, click the arrow next to **Message Queue** in the list: each product has a line on when to choose it. Drag **Kafka** onto the canvas: the box says Kafka.
2. Search the list for "postgre" and drag **PostgreSQL** onto the canvas.
3. Select the queue and click **Change** under **Product**: choose RabbitMQ, then "Not decided". Capacity and latency stay the same. ⌘Z works.

**Clouds**

4. Click an empty spot and set **Cloud** to AWS: the boxes show names such as Amazon RDS for PostgreSQL, with logos. Try Google Cloud and Azure.
5. With Google Cloud chosen, give the queue the product RabbitMQ and select it: it says that Google Cloud has no service of its own for it.
6. Click **Simulate**: the cost says that these are AWS prices.
7. Export a PNG: the logos are in it.

**Disaster recovery**

8. Draw two regions and put a service and a database in the first. Connect a client to the service, and the service to the database. Give the second region another cloud: what you put there gets the names of that cloud.
9. Select the database, tick **Standby copy in another region**, and enter 90 s for switching and 10 s for its data. Do the same for the service, with 30 s.
10. Click **Simulate** and lose the first region. **Disaster recovery** says it is down for about 90 s and that the last 10 s of data are lost. The boxes say where they run now.
11. Untick the standby copy of the database and lose the region again: requests fail until it is back.
12. With both standby copies, switch to **Stochastic**, set the duration to 300 s, and lose the region from second 60 on: errors appear for about 90 s and then stop.

**From code**

13. Import a design read from code, such as `examples/from-code/`: databases and queues already show their products.
