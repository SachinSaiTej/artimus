import { calm, CANVAS, component, EDIT, FAILURE, lostRegion, node, overloaded, RATE, running, SIMULATE } from './targets'
import { inTwoRegions } from './two-regions'
import type { Guide } from './types'

const TYPES = 'section[aria-label="Request types"]'
const REMOVE = '[title="Remove"]'
const start = { title: 'Start the simulator', text: 'Click Simulate.', target: [SIMULATE], done: ({ editor }) => running(editor) } satisfies Guide['steps'][number]

export const SIMULATE_GUIDES: Guide[] = [
  {
    id: 'load',
    title: 'Load and bottlenecks',
    summary: 'Send traffic through a service and find the part that gives in first.',
    start: { open: 'service', name: 'order-service' },
    rate: 400,
    steps: [
      { ...start, text: 'Click Simulate. 400 requests a second go through order-service.' },
      { title: 'How busy is each part?', text: 'Each box shows how much of its capacity is in use. Green has room, and red gets more than it can handle.', target: [CANVAS] },
      { title: 'Raise the traffic', text: 'Set the arrival rate to 1500 and watch the boxes.', target: [RATE, CANVAS], done: ({ editor }) => overloaded(editor) },
      { title: 'That is your bottleneck', text: 'order-db gets more than it can handle: its limit is 1000 requests a second. The results explain what that does to waiting times.', target: [node('order-db'), '[data-testid="simulate-scroll"]'] },
      { title: 'Find the limit', text: 'Lower the arrival rate until nothing is red. That is the most this design can take.', target: [RATE, CANVAS], done: ({ editor }) => calm(editor) },
    ],
    learned: 'The busiest part decides how much the whole system can take. The numbers are estimates for comparing designs, not promises.',
  },
  {
    id: 'failures',
    title: 'Failures',
    summary: 'Take a part down and see which requests fail.',
    start: { open: 'service', name: 'order-service' },
    rate: 400,
    steps: [
      start,
      { title: 'Take the database down', text: 'Under “What fails” keep “Component outage”, choose order-db under “Where”, and click “Add failure”.', target: FAILURE, done: ({ editor }) => editor?.faults.some((f) => f.kind === 'component_outage' && f.targetId === 'order-db') ?? false },
      { title: 'It is down', text: 'order-db is marked DOWN, and the results say how many requests fail because of it.', target: [node('order-db'), '[data-testid="outage"]'] },
      { title: 'Count what fails', text: 'Click Stochastic, then Run. This mode plays every single request, so you see which calls fail.', target: ({ see }) => (see('[aria-label="Traffic shape"]') ? ['has:Run'] : ['[aria-label="Simulation engine"]']), done: ({ see }) => see('[data-testid="failing-connections"]') },
      { title: 'Who notices?', text: 'These calls fail, so requests that need order-db fail too.', target: ['[data-testid="failing-connections"]'] },
      { title: 'Bring it back', text: 'Click the × next to the failure.', target: [REMOVE], done: ({ editor }) => editor?.faults.length === 0 },
    ],
    learned: 'You can try an outage before it happens. Parts and connections can also become slow or lose capacity, and in Stochastic mode a failure can start and end during the run.',
  },
  {
    id: 'fixes',
    title: 'Suggested fixes',
    summary: 'Ask how to fix an overload. Every suggestion was tried in the simulator first.',
    start: { open: 'service', name: 'order-service' },
    rate: 1800,
    steps: [
      { ...start, text: 'Click Simulate. 1800 requests a second are too many, and order-db turns red.' },
      { title: 'Ask for a fix', text: 'Click “How do I fix this?” in the results.', target: ['has:How do I fix this?'], done: ({ see }) => see('[data-testid="fix"]') },
      { title: 'Compare them', text: 'Each one shows what would be answered, how fast, and what it costs, now and with the fix.', target: ['[data-testid="fix"]'] },
      { title: 'Apply one', text: 'Click Apply. If something is still red, ask again and apply the next one.', target: ['[data-testid="fixes"]'], done: ({ editor }) => calm(editor) },
      { title: 'Change your mind', text: 'A fix is an ordinary change to your design, so Undo takes it back.', target: ['[title^="Undo"]'] },
    ],
    learned: 'The suggestions come from trying changes with your traffic, not from a general rule.',
  },
  {
    id: 'request-types',
    title: 'Request types',
    summary: 'Most people look and few buy. Give each kind of request its own path and share.',
    start: { open: 'service', name: 'order-service' },
    rate: 800,
    steps: [
      { ...start, text: 'Click Simulate. For now, every request uses the whole design.' },
      { title: 'Add the first type', text: 'Under “Request types”, choose GET /api/orders/{id}. Its path is taken from the code.', target: [TYPES], done: ({ editor }) => (editor?.doc.requestTypes?.length ?? 0) >= 1 },
      { title: 'Add the second', text: 'Now choose POST /api/orders. This one also needs catalog-service and Kafka.', target: [TYPES], done: ({ editor }) => (editor?.doc.requestTypes?.length ?? 0) >= 2 },
      { title: 'Set the shares', text: 'Make them different, such as 90 and 10, and press Enter. Most requests now only look.', target: [TYPES], done: ({ editor }) => new Set(editor?.doc.requestTypes?.map((t) => t.share)).size > 1 },
      { title: 'Results for each type', text: 'The results show the time for each kind of request, and the boxes show the load of both together.', target: ['[data-testid="type-results"]', CANVAS] },
    ],
    learned: 'Load now lands where it really does. Request types are saved with the design.',
  },
  {
    id: 'autoscaling',
    title: 'Changing traffic and autoscaling',
    summary: 'Traffic triples in seconds. Watch new copies start, and whether they are in time.',
    // Small enough for a spike to matter, with a database that keeps up.
    start: { open: 'service', name: 'order-service', change: (doc) => ({ ...doc, components: doc.components.map((c) => (c.id === 'order-service' ? { ...c, config: { ...c.config, capacityRps: 400 } } : c.id === 'order-db' ? { ...c, config: { ...c.config, capacityRps: 4000 } } : c)) }) },
    rate: 200,
    steps: [
      { title: 'Select order-service', text: 'Click order-service. In this example, one copy handles 400 requests a second.', target: [node('order-service')], done: ({ see }) => see('[data-testid="autoscaling"]') },
      { title: 'Turn on autoscaling', text: 'Tick “Autoscaling: add copies when busy”.', target: ['[data-testid="autoscaling"]'], done: ({ editor }) => component(editor, 'order-service')?.config.autoscaling !== undefined },
      { ...start, text: 'Click Simulate at the top.' },
      { title: 'Simulate over time', text: 'Click Stochastic. This mode plays single requests second by second, so it can show change.', target: ['[aria-label="Simulation engine"]'], done: ({ see }) => see('[aria-label="Traffic shape"]') },
      { title: 'Choose a spike', text: 'Set Traffic to “Sudden spike”. The peak is three times the arrival rate.', target: ['[aria-label="Traffic shape"]'], done: ({ value }) => value('[aria-label="Traffic shape"]') === 'spike' },
      { title: 'Run it', text: 'Click Run and wait a moment.', target: ['has:Run'], done: ({ see }) => see('[data-testid="chart-copies"]') },
      { title: 'Copies over time', text: 'The number of copies goes up after the spike begins, not with it: a new copy needs time to start. Until then, requests wait.', target: ['[data-testid="chart-copies"]'] },
    ],
    learned: 'Autoscaling helps with rising traffic, but a sudden spike is over the limit until the new copies are up.',
  },
  {
    id: 'cost',
    title: 'Cost',
    summary: 'See what a design costs per month, part by part.',
    start: { open: 'service', name: 'order-service' },
    rate: 400,
    steps: [
      start,
      { title: 'Estimated cost', text: 'A monthly estimate from AWS list prices for this traffic.', target: ['[data-testid="cost"]'] },
      { title: 'Part by part', text: 'Click “Cost per component”. It names the service behind each price.', target: ['[data-testid="cost"]'], done: ({ see }) => see('[data-testid="cost"] details[open]') },
      { title: 'Know the real price?', text: 'Click Edit, select order-db, enter a price at “Price ($ per month, whole component)”, and press Enter.', target: ({ editor, see }) => (editor?.mode === 'simulate' ? [EDIT] : see('has:Price ($') ? ['has:Price ($'] : [node('order-db')]), done: ({ editor }) => component(editor, 'order-db')?.config.monthlyCostUsd !== undefined },
      { title: 'Your price counts', text: 'Click Simulate again.', target: [SIMULATE], done: ({ editor }) => running(editor) },
      { title: 'A new total', text: 'The total now uses your number instead of the estimate.', target: ['[data-testid="cost"]'] },
    ],
    learned: 'Use the cost to compare two designs. It is not a forecast of your bill.',
  },
  {
    id: 'disaster-recovery',
    title: 'Disaster recovery',
    summary: 'Lose a whole region. See how long you are down and how much data is gone.',
    start: { open: 'service', name: 'order-service', change: inTwoRegions },
    rate: 400,
    steps: [
      { ...start, text: 'Click Simulate. Everything of order-service runs in Region 1.' },
      { title: 'Lose Region 1', text: 'Choose “Lose a region” and Region 1, then click “Add failure”.', target: FAILURE, done: ({ editor }) => lostRegion(editor) },
      { title: 'Down until it is back', text: 'Nothing can take over, so order-service is down until Region 1 is back.', target: ['[data-testid="recovery"]', CANVAS] },
      { title: 'Prepare a standby', text: 'Click Edit, select order-db, and tick “Standby copy in another region”.', target: ({ editor, see }) => (editor?.mode === 'simulate' ? [EDIT] : see('[data-testid="standby"]') ? ['[data-testid="standby"]'] : [node('order-db')]), done: ({ editor }) => component(editor, 'order-db')?.config.standby !== undefined },
      { title: 'Time and data', text: 'Set how long switching takes, and how far behind the data of the copy is.', target: ['[data-testid="standby"]'] },
      { title: 'And the service', text: 'A database alone answers nobody. Do the same for order-service.', target: ({ see }) => (see('[data-testid="standby"]') ? [node('order-service'), '[data-testid="standby"]'] : [node('order-service')]), done: ({ editor }) => component(editor, 'order-service')?.config.standby !== undefined },
      { title: 'Look again', text: 'Click Simulate. Region 1 is still lost, but now both work again in Region 2. The card shows the downtime and the lost seconds of data.', target: ({ editor }) => (editor?.mode === 'simulate' ? ['[data-testid="recovery"]', CANVAS] : [SIMULATE]), done: ({ editor, see }) => lostRegion(editor) && see('[data-testid="recovery"]') },
    ],
    learned: 'A standby copy turns “down until the region is back” into a known downtime and a known loss.',
  },
]
