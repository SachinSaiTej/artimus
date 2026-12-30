# Artimus: Product Requirements

> **A flight simulator for system design: Design it. Load it. Break it. Explain it.**

What Artimus must do and what it must not do. For why it exists, see [Vision](VISION.md); for
everything it does today, [Features](FEATURES.md).

## The product

Artimus is a system design and architecture engineering platform. It helps software engineers model
systems, describe them in a structured language (AAL), simulate how they behave under traffic,
limited capacity, and failures, and see the design of code that already exists.

## Who it is for

- **First:** people learning system design or preparing for interviews.
- **Also:** engineers and architects who need to understand or change an existing system.

## What users can do

| Need | Requirement |
|---|---|
| **Design** | Build an architecture from an empty canvas or a template. Add, connect, configure, and check components, and place them in regions and zones |
| **Keep** | Projects, saved designs, snapshots that can be compared and restored, import and export |
| **Load** | Set the traffic, steady or changing, with several kinds of requests, and see throughput, latency, queues, errors, utilization, and bottlenecks |
| **Break** | Take components, connections, zones, or whole regions down, slow them, or reduce their capacity, and see what else is hit and how it recovers |
| **Explain** | See why a result is what it is: the formula, its inputs, and its assumptions. Get fixes that were tried in the simulator and helped |
| **Decide** | Compare runs, availability, single points of failure, and estimated cost |
| **Practise** | Solve challenges with targets and get a reason for every one missed |
| **Read code** | Turn Python and Java repositories, docker-compose, Kubernetes, and Terraform into diagrams, with APIs, scheduled jobs, and events |
| **See the whole** | Look at all services of a project together, or only selected ones, and follow a request across them |
| **Zoom** | Go from a service to its classes, methods, and calls in order, down to the line of code |
| **Share** | Send a read-only link that others can simulate and copy |

## Principles

- **Visual first, structured underneath.** Every design is a readable, versioned AAL file.
- **Useful without AI.** The core never depends on it.
- **Same input, same result.** Simulations are repeatable, and random ones use a fixed seed.
- **Never guess.** What cannot be read from code or matched is shown as a gap.
- **Honest numbers.** Simulations and costs are for comparing designs, not predictions for production.
- **Vendor-neutral.** Components are types such as "event stream"; the product name is a detail.
- **Private by default.** Designs and code stay on the user's computer unless they share them.

## Quality requirements

- **One way to change a design.** Edits by hand, from code, or later from AI pass the same validation.
  An invalid file is refused as a whole, with a message that says why.
- **Safe reading of code.** Repository code is never run, and secrets are never copied.
- **No lost work.** Clear save status, undo, and snapshots; importing again keeps edits made by hand.
- **Compatible files.** Older AAL files keep opening. Breaking changes need a new major version and a migration.
- **Usable by keyboard,** with readable contrast, and without motion for those who turn it off.
- **Tested.** Type checks, unit tests, and browser tests run on every push.

## Not part of the product

- Predicting production performance, or simulating single network packets.
- Deploying infrastructure or connecting to live cloud accounts.
- Changing the user's code.
- A catalogue of every cloud vendor's products. Only the common choices for each component are offered.
- Billing and enterprise access control.

## Still to do

The steps and their order are in the [vision](VISION.md#what-comes-next). **[AI integration](AI_INTEGRATION.md)** comes last.
