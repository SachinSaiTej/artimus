# Artimus

[![CI](https://github.com/SachinSaiTej/artimus/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/SachinSaiTej/artimus/actions/workflows/ci.yml)

> **A flight simulator for system design: Design it. Load it. Break it. Explain it.**

Artimus lets you draw a system, send traffic through it, break parts of it, and see what happens
and why. It can also read an existing Python or Java codebase, draw the system for you, and let you
zoom from the whole system down to a single method.

Everything runs on your computer, and no AI is used. Your designs are stored in your browser. No
account is needed. [Signing in](services/api/README.md) is optional, needs a small server of your own, and can keep designs there.

![Six services of a sample shop, and everything that placing an order sets off](docs/images/project-view.png)

## Start

You need [Git](https://git-scm.com) and [Node.js](https://nodejs.org) 22 (22.12 or newer).

```bash
git clone https://github.com/SachinSaiTej/artimus.git
cd artimus
npm install
npm run dev
```

Open <http://127.0.0.1:5173>. Use this address, not `localhost`, which may not connect.

## Try it

### 1. Follow an order through a whole company

Prefer to be guided? Click **Features** at the bottom left and choose a **Live example**.

1. On the first screen, click **Open the sample project**. (If you already have a project:
   **Templates** → **Retail shop**.) You see six services, connected by Kafka topics and APIs.
2. On the right, click `POST /api/orders`. The path lights up, with each step listed.
3. Click the topic `order.placed` to see who publishes it and who consumes it.
4. On the left, click **None**, then tick order, inventory, and payment to see only those three.
5. Click `order-service`, then **Open this service**. The faded boxes are its neighbours; click one to go there.
6. Go back to the project and double-click `order-service`. You see its classes; double-click one to
   see its methods. Esc takes you back out.
7. Click `POST /api/orders` again, then **Show calls in order**, for every call across all services.

![Inside order-service: its classes by role, and what they call](docs/images/code-view.png)

### 2. Import the files yourself

1. Go back to **Projects** and create a new project with **+**.
2. Click **Import JSON** and select all six files in
   [`examples/from-code/retail-shop`](examples/from-code/retail-shop).
3. Click **Open project**.

### 3. Overload a system, then fix it

1. In a project, click **Import JSON** and choose [`examples/notes-app.aal.json`](examples/notes-app.aal.json).
2. Open **Simulate**. Near the bottom of the panel, under **Scenarios**, click ▷ next to **Busy day**:
   600 requests per second. The database turns red, because it can handle only 500.
3. Go back to **Edit**, select the database, and raise its capacity to 1000. Simulate again: it holds.
4. Add a failure in **Simulate**, such as an outage of the database, and see what it takes down.

### 4. Take a challenge

In a project, open **Challenges**. You get a brief and a budget, design the system, and are told
which targets you missed and why.

### 5. Read your own code

Works for Python and Java. It only reads files; it never runs your code or copies secret values.

```bash
npm run ingest -- ../my-service -o my-service.aal.json
```

Then use **Import JSON**. For several services, run it once per repository and import all the
files into one project. Files saved directly in the `artimus` folder like this are ignored by git.
[More about reading code](docs/ingest/INGEST.md)

Double-click a service to look inside it. To open line numbers in VS Code, click **Set the folder**
at the bottom right and enter the folder you ran `ingest` on.

## Learn AAL

Every design is a readable JSON file in **AAL**, the Artimus Architecture Language.
**[Learn AAL](LEARNME.md)** teaches it from an empty file to a system you can simulate.

## Vision

Most system designs are drawings: they cannot tell you whether the system will hold. Artimus
makes a design something you can test before building it, and keeps it connected to the real code
afterwards.

Today you can design and simulate systems, choose real products and clouds, and lose a whole region to
see how long recovery takes. You can turn repositories into diagrams, zoom from a whole company's
services down to one method, and see what a change affects. **AI integration** comes last, with every
change checked and approved by you.

[The full vision](docs/VISION.md) · [What is planned for AI](docs/AI_INTEGRATION.md)

## Good to know

- Simulation results are estimates for comparing designs, not predictions for production.
  [How it calculates](docs/simulation/SIMULATION_MODEL.md)
- Costs are rough, based on AWS list prices.
- Without an account, designs live in one browser. Clearing its site data deletes them; use **Back up** on the
  start page to keep a copy of everything, and **Restore** to bring it back, also in another browser.
- Press **⌘K** (Ctrl K) anywhere to find a component, run an action, or open another design.
- Share links only open on your own computer until Artimus is hosted somewhere.

**Something wrong?** [Open an issue](https://github.com/SachinSaiTej/artimus/issues) with what you
clicked, what you expected, and what happened. If a diagram made from code is wrong, say what is missing.

| Problem | Fix |
|---|---|
| The page does not open | Use `http://127.0.0.1:5173`, not `localhost` |
| Install or build fails | Check that `node --version` shows 22.12 or a newer 22 |
| Import is refused | The message names the problem; see [Fixing errors](LEARNME.md#8-fixing-errors) |
| A service has no zoom button | Only designs made from Python or Java have one. If yours was made before zooming existed, run `ingest` again, import the file, and choose **Update it** |
| `ingest` finds nothing | It reads Python, Java, docker-compose, Kubernetes, and Terraform only |

## All documents

| I want to… | Read |
|---|---|
| Learn the language | [LEARNME.md](LEARNME.md) |
| See every feature | [docs/FEATURES.md](docs/FEATURES.md) |
| Know why it exists and where it is going | [docs/VISION.md](docs/VISION.md) |
| Read the product requirements | [docs/PRD.md](docs/PRD.md) |
| See what comes next | [docs/VISION.md](docs/VISION.md#what-comes-next) · [AI](docs/AI_INTEGRATION.md) |
| Turn code into diagrams | [docs/ingest/INGEST.md](docs/ingest/INGEST.md) |
| Look up an AAL field, type, or rule | [Specification](docs/aal/AAL_SPECIFICATION.md) · [Component types](docs/aal/COMPONENT_CATALOGUE.md) · [Validation rules](docs/aal/VALIDATION_RULES.md) |
| Understand the simulation | [docs/simulation/SIMULATION_MODEL.md](docs/simulation/SIMULATION_MODEL.md) |
| Test features in detail | [docs/TESTING_GUIDE.md](docs/TESTING_GUIDE.md) |
| Host it | [docs/DEPLOY.md](docs/DEPLOY.md) |
| Work on the code | [AI_HANDOFF.md](AI_HANDOFF.md) |
| Report a security problem | [SECURITY.md](SECURITY.md) |

## For developers

| Folder | What it is |
|---|---|
| `apps/web` | The app: React, TypeScript, Vite |
| `packages/aal-spec` | The language: schema, validation, commands |
| `packages/simulation-engine` | Load, failures, cost, availability |
| `packages/ingest` | Reads code and infrastructure files |
| `packages/layout` | Arranges diagrams |

```bash
npm run verify   # type checks and unit tests
npm run build    # production build
npx playwright install chromium   # once, before the first browser tests
npm run e2e      # browser tests, against the production build
npm run e2e:account   # the app with the server; see services/api/README.md
```

No license has been chosen yet, so please ask before reusing the code.
