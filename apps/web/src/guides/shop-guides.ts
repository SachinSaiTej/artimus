/** Guides on the retail shop: six services read from code. */
import type { EditorState, Guide } from './types'

export const node = (id: string) => `.react-flow__node[data-id="${id}"]`
export const service = (name: string) => `[data-kind="service"] >> has:${name}`
const RATE = '[data-testid="simulate-scroll"] >> has:Arrival rate'
const RESULTS = '[data-testid="simulate-scroll"]'

export const overloaded = (editor: EditorState | null) => editor?.mode === 'simulate' && (editor.result?.components.some((c) => c.status === 'overloaded') ?? false)
export const running = (editor: EditorState | null) => editor?.mode === 'simulate' && editor.result !== null

export const API_PATHS: Guide = {
  id: 'api-paths',
  title: 'Follow an API',
  summary: 'Pick an API read from the code and see every part it touches, with the queries it runs.',
  start: { open: 'service', name: 'order-service' },
  steps: [
    { title: 'This is order-service', text: 'It was read from Java code, not drawn. The faded boxes are other services of the shop that it talks to.', target: [node('order-service')] },
    { title: 'Open its APIs', text: 'Click APIs at the top to list every API and event the code handles.', target: ['has:APIs'], done: ({ see }) => see('aside[aria-label="APIs"]') },
    { title: 'Pick one', text: 'Click POST /api/orders. This is what runs when someone places an order.', target: ['[title="POST /api/orders"]'], done: ({ see }) => see('[data-testid="api-steps"]') },
    { title: 'See its path', text: 'Everything this API reaches stays bright, and the rest is dimmed.', target: ['.react-flow'] },
    { title: 'Read each step', text: 'In order: which part calls which, the query it runs, and the file and line it was read from.', target: ['[data-testid="api-steps"]'] },
    { title: 'Show the calls in order', text: 'Click “Show calls in order” for the same story as a sequence diagram, down to the methods and into other services.', target: ['has:Show calls in order'], done: ({ see }) => see('[data-testid="sequence-message"]') },
  ],
  learned: 'You can follow any API from the request to the database and into other services, without opening the code.',
}

export const LOAD: Guide = {
  id: 'load',
  title: 'Load and bottlenecks',
  summary: 'Send traffic through a service and find the part that gives in first.',
  start: { open: 'service', name: 'order-service' },
  rate: 400,
  steps: [
    { title: 'Start the simulator', text: 'Click Simulate. 400 requests a second go through order-service.', target: ['text:Simulate'], done: ({ editor }) => running(editor) },
    { title: 'How busy is each part?', text: 'Each box shows how much of its capacity is in use. Green has room, and red gets more than it can handle.', target: ['.react-flow'] },
    { title: 'Raise the traffic', text: 'Set the arrival rate to 1500 and watch the boxes.', target: [RATE, '.react-flow'], done: ({ editor }) => overloaded(editor) },
    { title: 'That is your bottleneck', text: 'order-db turned red first: it handles 1000 requests a second. The results explain what this does to waiting times.', target: [node('order-db'), RESULTS] },
    { title: 'Find the limit', text: 'Lower the arrival rate until nothing is red. That is the most this design can take.', target: [RATE, '.react-flow'], done: ({ editor }) => running(editor) && !overloaded(editor) },
  ],
  learned: 'The busiest part decides how much the whole system can take. The numbers are estimates for comparing designs, not promises.',
}

export const PROJECT_VIEW: Guide = {
  id: 'project-view',
  title: 'The whole project',
  summary: 'See how services talk to each other, and follow one API through all of them.',
  start: { open: 'project' },
  steps: [
    { title: 'Six services, one picture', text: 'Each box is one repository. The rounded labels between them are Kafka topics, and dashed boxes are systems outside the project.', target: ['.react-flow'] },
    { title: 'Follow an order', text: 'Click POST /api/orders to see everything that one request sets off.', target: ['aside[aria-label="Details"] >> has:/api/orders'], done: ({ see }) => see('[data-testid="project-path"]') },
    { title: 'Across all services', text: 'Each stage says which service acts, what it received, and what it does. This goes on after the API has answered.', target: ['[data-testid="project-path"]', '.react-flow'] },
    { title: 'Who uses this topic?', text: 'Click the topic order.placed on the canvas.', target: [node('topic:order.placed')], done: ({ see }) => see('[data-testid="topic-details"]') },
    { title: 'Publishers and consumers', text: 'Here is who sends this message and who receives it, with the line of code for each.', target: ['[data-testid="topic-details"]'] },
    { title: 'Look at fewer services', text: 'Untick a service on the left to hide it. Use this to look at a few of them on their own.', target: ['aside[aria-label="Services"]'], done: ({ see }) => see('has:Show who else they talk to') },
    { title: 'Keep the neighbours in sight', text: 'Tick “Show who else they talk to”. The hidden ones come back faded, like neighbouring countries on a map.', target: ['has:Show who else they talk to'], done: ({ see }) => see('[data-kind="neighbour"]') },
  ],
  learned: 'You can see how services depend on each other, follow one request through all of them, and focus on the few you care about.',
}
