import { applyCommand, type AalDocument } from '@artimus/aal-spec'
import { loadSampleProject } from '../app/sample-project'
import { CANVAS, component, node, SIMULATE, service } from './targets'
import type { Guide } from './types'

const CLASS = (name: string) => `.react-flow__node:has([data-code-node="unit"] [title^="${name} ·"])`
const IMPACT = '[data-testid="impact"]'
const DRIFT = '[data-testid="drift"]'
const SIMULATION = '[data-testid="project-simulation"]'

const without = (id: string) => (doc: AalDocument): AalDocument => {
  const result = applyCommand(doc, { op: 'removeComponent', id })
  return result.ok ? result.doc : doc
}

/** Hands the shop's own file to the file field, as if the user had picked it. */
async function pickExampleFile(): Promise<void> {
  const file = (await loadSampleProject()).find((raw) => (raw as AalDocument).system.name === 'order-service')
  const input = document.querySelector<HTMLInputElement>('[aria-label="File from npm run ingest"]')
  if (!file || !input) throw new Error('Open “Compare with the code” first.')
  const transfer = new DataTransfer()
  transfer.items.add(new File([JSON.stringify(file)], 'order-service.aal.json', { type: 'application/json' }))
  input.files = transfer.files
  input.dispatchEvent(new Event('change', { bubbles: true }))
}

export const CODE_GUIDES: Guide[] = [
  {
    id: 'api-paths',
    title: 'Follow an API',
    summary: 'Pick an API read from the code and see every part it touches, with the queries it runs.',
    start: { open: 'service', name: 'order-service' },
    steps: [
      { title: 'This is order-service', text: 'It was read from Java code, not drawn. The faded boxes are other services of the shop that it talks to.', target: [node('order-service')] },
      { title: 'Open its APIs', text: 'Click APIs at the top to list every API and event the code handles.', target: ['has:APIs'], done: ({ see }) => see('aside[aria-label="APIs"]') },
      { title: 'Pick one', text: 'Click POST /api/orders. This is what runs when someone places an order.', target: ['[title="POST /api/orders"]'], done: ({ see }) => see('[data-testid="api-steps"]') },
      { title: 'See its path', text: 'Everything this API reaches stays bright, and the rest is dimmed.', target: [CANVAS] },
      { title: 'Read each step', text: 'In order: which part calls which, the query it runs, and the file and line it was read from.', target: ['[data-testid="api-steps"]'] },
      { title: 'Show the calls in order', text: 'Click “Show calls in order” for the same story as a sequence diagram, down to the methods and into other services.', target: ['has:Show calls in order'], done: ({ see }) => see('[data-testid="sequence-message"]') },
    ],
    learned: 'You can follow any API from the request to the database and into other services, without opening the code.',
  },
  {
    id: 'jobs',
    title: 'Scheduled jobs',
    summary: 'Find what runs on a timer, how often, and what it does.',
    start: { open: 'service', name: 'order-service' },
    steps: [
      { title: 'A job on the diagram', text: 'This box stands for the timers in the code. It says how often they run.', target: [node('order-service-timers')] },
      { title: 'Open the jobs', text: 'Click Jobs at the top.', target: ['has:Jobs'], done: ({ see }) => see('aside[aria-label="Jobs"]') },
      { title: 'Pick the job', text: 'Click cancelUnpaidOrders.', target: ['[title="cancelUnpaidOrders"]'], done: ({ see }) => see('[data-testid="api-steps"]') },
      { title: 'What it does', text: 'It looks for unpaid orders, cancels them, and tells the other services. Queries and lines of code are listed for each step.', target: ['[data-testid="api-steps"]', CANVAS] },
    ],
    learned: 'Work that nobody asks for by hand is easy to forget. Here it is on the diagram, with its timing and its steps.',
  },
  {
    id: 'zoom',
    title: 'Zoom into the code',
    summary: 'From the whole shop into a service, a class, and a method, and back out.',
    start: { open: 'project' },
    steps: [
      { title: 'Go into a service', text: 'Double-click order-service.', target: [service('order-service')], done: ({ see }) => see('[data-code-node="unit"]') },
      { title: 'Its classes', text: 'These are the classes in the code, and who calls whom.', target: ['[role="region"][aria-label="Code"] .react-flow'] },
      { title: 'Go into a class', text: 'Double-click OrderService.', target: [CLASS('OrderService')], done: ({ see }) => see('[data-code-node="focus"]') },
      { title: 'Pick a method', text: 'Click place(request).', target: ['text:place(request)'], done: ({ see }) => see('[data-testid="method-details"]') },
      { title: 'What it calls', text: 'On the right are its calls in order, who calls it, and the line in the file.', target: ['[data-testid="method-details"]'] },
      { title: 'Back out', text: 'Press Esc until you see the whole shop again. The names at the top also take you back.', target: ['[aria-label="Breadcrumbs"]'], done: ({ see }) => !see('[role="region"][aria-label="Code"]') },
    ],
    learned: 'One picture at every level, from the system down to a method, and always a way back.',
  },
  {
    id: 'impact',
    title: 'What does a change affect?',
    summary: 'Before you touch something, see every API, job, and service that depends on it.',
    start: { open: 'service', name: 'catalog-service' },
    steps: [
      { title: 'Select the cache', text: 'Say you want to change how products are cached. Click catalog-cache.', target: [node('catalog-cache')], done: ({ see }) => see('has:What does a change affect?') },
      { title: 'Ask', text: 'Click “What does a change affect?”.', target: ['has:What does a change affect?'], done: ({ see }) => see(IMPACT) },
      { title: 'Everything that depends on it', text: 'APIs of this service, and also other services that call them. The parts in between stay bright on the diagram.', target: [IMPACT, CANVAS] },
    ],
    learned: 'This also works for a class or a method when you zoom into the code, and in the project view.',
  },
  {
    id: 'compare',
    title: 'Compare with the code',
    summary: 'Find where the design and the code no longer match.',
    start: { open: 'service', name: 'order-service', change: without('order-db') },
    steps: [
      { title: 'Something is missing', text: 'In this example, someone removed order-db from the design, but the code still uses it.', target: [CANVAS] },
      { title: 'Open the comparison', text: 'Click “Compare with the code” on the right.', target: ['has:Compare with the code'], done: ({ see }) => see(DRIFT) },
      { title: 'Give it the code', text: 'Usually you open the file that “npm run ingest” made from your repository. Here, use the example.', target: [DRIFT], done: ({ see }) => see('[data-testid="drift-item"]'), action: { label: 'Use the example file', run: pickExampleFile } },
      { title: 'What differs', text: 'Every difference is listed: what only the code has, and what only the design has.', target: [DRIFT] },
      { title: 'Take it over', text: 'Click “Add to the design” for order-db. Nothing changes without you.', target: ['[data-testid="drift-item"]', CANVAS], done: ({ editor }) => component(editor, 'order-db') !== undefined },
      { title: 'There it is', text: 'New parts are placed to the right of everything else. Click this button to fit the whole design on the screen.', target: ['.react-flow__controls-fitview', CANVAS] },
    ],
    learned: 'You decide for each difference, and each one can be undone. Run it from time to time to keep a design honest.',
  },
]

export const PROJECT_GUIDES: Guide[] = [
  {
    id: 'project-view',
    title: 'The whole project',
    summary: 'See how services talk to each other, and follow one API through all of them.',
    start: { open: 'project' },
    steps: [
      { title: 'Six services, one picture', text: 'Each box is one repository. The rounded labels between them are Kafka topics, and dashed boxes are systems outside the project.', target: [CANVAS] },
      { title: 'Follow an order', text: 'Click POST /api/orders to see everything that one request sets off.', target: ['aside[aria-label="Details"] >> text:POST/api/orders'], done: ({ see }) => see('[data-testid="project-path"]') },
      { title: 'Across all services', text: 'Each stage says which service acts, what it received, and what it does. This goes on after the API has answered.', target: ['[data-testid="project-path"]', CANVAS] },
      { title: 'Who uses this topic?', text: 'Click the topic order.placed on the canvas.', target: [node('topic:order.placed')], done: ({ see }) => see('[data-testid="topic-details"]') },
      { title: 'Publishers and consumers', text: 'Here is who sends this message and who receives it, with the line of code for each.', target: ['[data-testid="topic-details"]'] },
      { title: 'Look at fewer services', text: 'Untick a service on the left to hide it. Use this to look at a few of them on their own.', target: ['aside[aria-label="Services"]'], done: ({ see }) => see('has:Show who else they talk to') },
      { title: 'Keep the neighbours in sight', text: 'Tick “Show who else they talk to”. The hidden ones come back faded, like neighbouring countries on a map.', target: ['has:Show who else they talk to'], done: ({ see }) => see('[data-kind="neighbour"]') },
    ],
    learned: 'You can see how services depend on each other, follow one request through all of them, and focus on the few you care about.',
  },
  {
    id: 'project-simulation',
    title: 'Simulate all services',
    summary: 'Send orders into the shop and see which service suffers when another is down.',
    start: { open: 'project' },
    steps: [
      { title: 'Start', text: 'Click Simulate. 100 orders a second enter at order-service and go on through Kafka to the others.', target: [SIMULATE], done: ({ see }) => see(SIMULATION) },
      { title: 'Load on every service', text: 'Each box shows its busiest part. The panel lists the same numbers.', target: [CANVAS, SIMULATION] },
      { title: 'Take a service down', text: 'Tick “down” next to inventory-service.', target: ['section[aria-label="Services"]'], done: ({ see }) => see('section[aria-label="Messages waiting"]') },
      { title: 'Messages wait', text: 'Orders are still accepted. Their messages pile up in Kafka until inventory-service is back.', target: ['section[aria-label="Messages waiting"]', CANVAS] },
      { title: 'Now a direct call', text: 'Tick “down” next to catalog-service. order-service calls it directly, so every order fails.', target: ['section[aria-label="Services"]', `${SIMULATION} [role="status"]`], done: ({ see }) => see('[aria-label="Take catalog-service down"]:checked') },
    ],
    learned: 'Services that talk through messages survive each other’s outages, while direct calls pass them on.',
  },
]

export const SHARE_GUIDES: Guide[] = [
  {
    id: 'share',
    title: 'Share links',
    summary: 'Send a read-only link. The design is inside the link, so nothing is uploaded.',
    start: { open: 'service', name: 'order-service' },
    steps: [
      { title: 'Open Share', text: 'Click Share at the top.', target: ['text:Share'], done: ({ see }) => see('[role="dialog"][aria-label="Share"]') },
      { title: 'What goes along', text: 'File names, line numbers, and queries stay out unless you tick them.', target: ['[role="dialog"][aria-label="Share"]'] },
      { title: 'The link', text: 'Copy it and open it in another tab. Whoever has it can look around and simulate, and save a copy to change it.', target: ['[aria-label="Link"]', 'text:Copy link'] },
    ],
    learned: 'A link shows the design as it is now. Later changes are not in it, and you cannot take it back.',
  },
  {
    id: 'exports',
    title: 'Exports',
    summary: 'Take a design with you as a picture, Mermaid, C4, or a file to import again.',
    start: { open: 'service', name: 'order-service' },
    steps: [
      { title: 'Open Export', text: 'Click Export at the top.', target: ['text:Export'], done: ({ see }) => see('[role="menu"][aria-label="Export"]') },
      { title: 'Choose a format', text: 'Pictures are for slides, Mermaid is for GitHub and Notion, and C4 is for architecture tools. Pick one to download it.', target: ['[role="menu"][aria-label="Export"]'], done: ({ see }) => !see('[role="menu"][aria-label="Export"]') },
      { title: 'And back again', text: 'AAL JSON holds everything and can be imported again. On the projects page you can also import Mermaid flowcharts.', target: ['text:Export'] },
    ],
    learned: 'Your designs are not locked in. Use AAL JSON to move one, and Mermaid or a picture to show it.',
  },
]
