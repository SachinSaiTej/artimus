import { AAL_VERSION, placements, readDismissedChecks } from '@artimus/aal-spec'
import { readDecision } from '../editor/decision'
import { CANVAS, component, node, palette } from './targets'
import { inTwoRegions } from './two-regions'
import type { EditorState, Guide } from './types'

const ofType = (editor: EditorState | null, type: string) => editor?.doc.components.filter((c) => c.type === type) ?? []
const regionsOf = (editor: EditorState | null, id: string) => (editor ? (placements(editor.doc).get(id) ?? []).map((p) => p.id) : [])
const TEXT = '[aria-label="AAL text"]:is(textarea)'
const PRODUCT = '[data-testid="product"]'
const DECISION = '[data-testid="decision"]'
const CHECKS = 'section[aria-label="Design checks"]'

export const DESIGN_GUIDES: Guide[] = [
  {
    id: 'drawing',
    title: 'Drawing and connecting',
    summary: 'Place parts on an empty canvas, connect them, take a step back, and tidy up.',
    start: { open: 'design', design: () => ({ aalVersion: AAL_VERSION, system: { id: 'guide-drawing', name: 'My drawing' }, components: [], connections: [], groups: [], scenarios: [], metadata: {} }) },
    steps: [
      { title: 'Place a service', text: 'Drag Service from the list on the left onto the canvas.', target: [palette('Service'), CANVAS], done: ({ editor }) => ofType(editor, 'service').length > 0 },
      { title: 'Place a cache', text: 'Drag a Cache next to it. The search field above the list finds parts by name.', target: [palette('Cache'), CANVAS], done: ({ editor }) => ofType(editor, 'cache').length > 0 },
      { title: 'Connect them', text: 'Drag from the dot on the right edge of the service to the cache.', target: [CANVAS], done: ({ editor }) => (editor?.doc.connections.length ?? 0) > 0 },
      { title: 'Rename it', text: 'Click the service, then change its name on the right and press Enter.', target: ({ see }) => (see('text:Name') ? ['text:Name'] : [CANVAS]), done: ({ editor }) => ofType(editor, 'service').some((c) => c.name !== 'Service') },
      { title: 'Undo', text: 'Every change can be undone. Click the Undo arrow, or press ⌘Z.', target: ['[title^="Undo"]'], done: ({ editor }) => ofType(editor, 'service').every((c) => c.name === 'Service') },
      { title: 'Tidy up', text: '“Auto-layout” arranges the boxes for you. Use it whenever a design gets messy.', target: ['has:Auto-layout'] },
    ],
    learned: 'You can place, connect, rename, undo, and arrange. Your own designs are kept when you click Save.',
  },
  {
    id: 'products',
    title: 'Products and clouds',
    summary: 'Say that a database is MySQL or an event stream is Kafka, and what it is called on AWS, Google Cloud, or Azure.',
    start: { open: 'service', name: 'order-service' },
    steps: [
      { title: 'Choose a cloud', text: 'Set Cloud on the right to AWS.', target: ['has:Cloud'], done: ({ editor }) => editor?.doc.cloud !== undefined },
      { title: 'Names and logos', text: 'Each part now shows what it is called there, such as Amazon RDS, with its logo.', target: [node('order-db'), node('kafka')] },
      { title: 'Select the database', text: 'Click order-db.', target: [node('order-db')], done: ({ see }) => see(PRODUCT) },
      { title: 'See the other products', text: 'Click Change. Each product has a line on when to choose it.', target: [PRODUCT], done: ({ see }) => see('[role="radiogroup"][aria-label="Product"]') },
      { title: 'Choose another', text: 'Pick a different database, such as MySQL.', target: [PRODUCT, node('order-db')], done: ({ editor }) => component(editor, 'order-db')?.product !== undefined && component(editor, 'order-db')?.product !== 'postgresql' },
    ],
    learned: 'A product changes the name, the logo, and the advice. Capacity, speed, and price stay as they are, because they depend on how you run it.',
  },
  {
    id: 'regions',
    title: 'Regions and zones',
    summary: 'Draw where things run, and run copies in more than one place.',
    start: { open: 'service', name: 'order-service', change: inTwoRegions },
    steps: [
      { title: 'Two regions', text: 'For this example, order-service runs in Region 1, and Region 2 is still empty. You draw your own by dragging Region or Zone from the list.', target: [node('region-1'), node('region-2'), palette('Region')] },
      { title: 'Select order-service', text: 'Click order-service. “Runs in” on the right shows where it has copies.', target: ({ see }) => (see('[data-testid="runs-in"]') ? ['[data-testid="runs-in"]'] : [node('order-service')]), done: ({ see }) => see('[data-testid="runs-in"]') },
      { title: 'Run two copies', text: 'Set Replicas to 2 and press Enter.', target: ['text:Replicas'], done: ({ editor }) => Number(component(editor, 'order-service')?.config.replicas) >= 2 },
      { title: 'One in each region', text: 'Tick Region 2 under “Runs in”.', target: ['[data-testid="runs-in"]'], done: ({ editor }) => ['region-1', 'region-2'].every((id) => regionsOf(editor, 'order-service').includes(id)) },
      { title: 'Distance costs time', text: 'Calls between regions take longer, and the simulator adds that. Click the name of a region to change how long.', target: [node('region-2'), node('region-1')] },
    ],
    learned: 'You can say where each copy runs. “Disaster recovery” shows what happens when a region is lost.',
  },
  {
    id: 'text',
    title: 'The design as text',
    summary: 'Edit the diagram and its text side by side. Each follows the other.',
    start: { open: 'service', name: 'order-service' },
    steps: [
      { title: 'Open the text', text: 'Click the { } button at the top.', target: ['button[aria-label="AAL text"]'], done: ({ see }) => see(TEXT) },
      { title: 'This is AAL', text: 'The whole design in a small language of its own. The diagram is drawn from it.', target: [TEXT] },
      { title: 'Change the text', text: 'Find "name": "Users" in the text and change Users to Shoppers. The box on the canvas follows.', target: [TEXT, node('users')], done: ({ editor }) => component(editor, 'users')?.name !== 'Users' },
      { title: 'Make a mistake', text: 'Delete a comma or a quote somewhere. The diagram stays as it was, and the problem is named.', target: [TEXT], done: ({ see }) => see('[data-testid="text-problems"]') },
      { title: 'Go back', text: 'Click “Back to the diagram’s text”.', target: ["has:Back to the diagram's text"], done: ({ see }) => see(TEXT) && !see('[data-testid="text-problems"]') },
    ],
    learned: 'Valid text changes the diagram at once and can be undone. Text with a mistake never breaks your design.',
  },
  {
    id: 'decisions',
    title: 'Decision notes',
    summary: 'Write down why you chose something, where everyone will look for it.',
    start: { open: 'service', name: 'order-service' },
    steps: [
      { title: 'Select the database', text: 'Click order-db.', target: [node('order-db')], done: ({ see }) => see(DECISION) },
      { title: 'Why this?', text: 'Write a reason under “Why this?”, then click into the next field.', target: [DECISION], done: ({ editor }) => Boolean(readDecision(component(editor, 'order-db')?.metadata ?? {})?.reason) },
      { title: 'What else did you consider?', text: 'Name an alternative, and click into the next field.', target: [DECISION], done: ({ editor }) => Boolean(readDecision(component(editor, 'order-db')?.metadata ?? {})?.alternatives) },
      { title: 'Marked on the diagram', text: 'The box now has a small mark. Point at it to read the note.', target: [node('order-db')] },
    ],
    learned: 'The note is saved with the design. A share link leaves it out unless you say otherwise.',
  },
  {
    id: 'snapshots',
    title: 'Snapshots',
    summary: 'Keep a version before a big change, compare, and go back.',
    start: { open: 'service', name: 'order-service' },
    steps: [
      { title: 'Open snapshots', text: 'Click Snapshots at the top.', target: ['text:Snapshots'], done: ({ see }) => see('text:Capture') },
      { title: 'Keep this version', text: 'Give it a name if you like, and click Capture.', target: ['text:Capture'], done: ({ see }) => see('text:Compare') },
      { title: 'Now change something', text: 'Click Kafka on the canvas and press Delete.', target: [node('kafka')], done: ({ editor }) => editor !== null && !component(editor, 'kafka') },
      { title: 'What changed?', text: 'Click Compare on your snapshot.', target: ['text:Compare'], done: ({ see }) => see('[data-testid="diff-view"]') },
      { title: 'Go back', text: 'Click Restore. Kafka and its connections come back.', target: ['[title="Restore this snapshot"]'], done: ({ editor }) => component(editor, 'kafka') !== undefined },
    ],
    learned: 'Take a snapshot before a big change. You can always see what is different and return to it.',
  },
  {
    id: 'design-checks',
    title: 'Design checks',
    summary: 'Fixed rules look for common weak spots, such as a call without a timeout.',
    start: { open: 'service', name: 'order-service' },
    steps: [
      { title: 'Open the checks', text: 'Click “Design checks” at the bottom right.', target: [CHECKS], done: ({ see }) => see('[data-testid="design-check"]') },
      { title: 'What was found', text: 'Each group says what the weak spot is and why it matters. Click a finding to see it on the diagram.', target: [CHECKS, CANVAS] },
      { title: 'Not a problem here?', text: 'Click Dismiss on a finding, give a reason, and press Enter.', target: [CHECKS, CANVAS], done: ({ editor }) => editor !== null && readDismissedChecks(editor.doc).length > 0 },
    ],
    learned: 'The same design always gives the same findings. What you dismiss is kept with its reason, and you can bring it back.',
  },
  {
    id: 'calculator',
    title: 'Calculator',
    summary: 'From users per day to requests per second, storage, and servers.',
    start: { open: 'service', name: 'order-service' },
    steps: [
      { title: 'Open the calculator', text: 'Click Calculator on the right.', target: ['text:Calculator'], done: ({ see }) => see('dialog[aria-label="Calculator"]') },
      { title: 'Enter your users', text: 'Set “Users per day” to 5000000 and watch the results.', target: ['dialog >> has:Users per day'], done: ({ value }) => value('dialog input') === '5000000' },
      { title: 'See how it is worked out', text: 'Each result says how it was calculated, so you can explain it in an interview.', target: ['dialog dl'] },
      { title: 'Try it on the design', text: 'Click the Simulate button at the bottom to send that many requests through order-service.', target: ['dialog >> has:requests/s'], done: ({ editor, see }) => editor?.mode === 'simulate' && !see('dialog[aria-label="Calculator"]') },
    ],
    learned: 'A rough number is enough to choose a design, and you can test it straight away.',
  },
]
