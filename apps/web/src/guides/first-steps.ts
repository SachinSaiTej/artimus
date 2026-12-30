/** The three guides to start with: each is a small design of its own, not the retail shop. */
import { AAL_VERSION, placements, type AalComponent, type AalConnection, type AalDocument } from '@artimus/aal-spec'
import { computeAvailability, lostPlaces } from '@artimus/simulation-engine'
import type { EditorState, Guide, GuideStep } from './types'

const ofType = (doc: AalDocument, type: string) => doc.components.filter((c) => c.type === type)
const linked = (doc: AalDocument, from: string, to: string) => {
  const typeOf = new Map(doc.components.map((c) => [c.id, c.type]))
  return doc.connections.some((k) => typeOf.get(k.from) === from && typeOf.get(k.to) === to)
}
const overloaded = ({ mode, result }: EditorState) => mode === 'simulate' && (result?.components.some((c) => c.status === 'overloaded') ?? false)
const calm = (s: EditorState) => s.mode === 'simulate' && s.result !== null && !overloaded(s)
const down = ({ doc, faults }: EditorState, type: string) => faults.some((f) => f.kind === 'component_outage' && ofType(doc, type).some((c) => c.id === f.targetId))
const lostZone = ({ mode, faults }: EditorState) => mode === 'simulate' && faults.some((f) => f.kind === 'zone_outage')
/** Every copy of it was in a place that is gone. */
const gone = ({ doc, faults }: EditorState, type: string) => {
  const lost = lostPlaces(doc, faults)
  const where = placements(doc)
  return ofType(doc, type).some((c) => {
    const places = where.get(c.id) ?? []
    return places.length > 0 && places.every((p) => lost.has(p.id))
  })
}
const inTwoZones = (doc: AalDocument, type: string) => ofType(doc, type).some((c) => Number(c.config.replicas) >= 2 && (placements(doc).get(c.id) ?? []).filter((p) => p.kind === 'zone').length >= 2)
const singlePoints = (doc: AalDocument) => {
  const [client] = ofType(doc, 'client')
  // Unknown is not the same as none.
  return (client && computeAvailability(doc, client.id)?.spofIds) ?? ['unknown']
}

const part = (id: string, type: string, name: string, x: number, y: number, capacityRps?: number, processingLatencyMs?: number): AalComponent => ({
  id, type, name, position: { x, y }, config: capacityRps ? { capacityRps, processingLatencyMs, replicas: 1 } : {}, metadata: {},
})
const calls = (from: string, to: string): AalConnection => ({ id: `${from}>${to}`, from, to, type: 'synchronous', config: {}, metadata: {} })
const design = (id: string, name: string, components: AalComponent[], connections: AalConnection[], groups: AalDocument['groups'] = []): AalDocument => ({
  aalVersion: AAL_VERSION,
  system: { id: `guide-${id}`, name },
  components,
  connections,
  groups,
  scenarios: [],
  metadata: {},
})

/** For steps that only look at the design and the simulator. */
const editor = (check: (state: EditorState) => boolean): GuideStep['done'] => (view) => view.editor !== null && check(view.editor)
const RATE = '[data-testid="simulate-scroll"] >> has:Arrival rate'
const FAILURE = ['[aria-label="What fails"]', '[aria-label="Where"]', 'text:Add failure']
const node = (id: string) => `.react-flow__node[data-id="${id}"]`
const palette = (name: string) => `[title="Drag to add a ${name}"]`

export const FIRST_STEPS: Guide[] = [
  {
    id: 'first-design',
    title: 'Build your first design',
    summary: 'Put three parts on the canvas, connect them, and send traffic through.',
    rate: 500,
    start: { open: 'design', design: () => design('first-design', 'My first design', [], []) },
    steps: [
      { title: 'Add a client', target: [palette('Client'), '.react-flow'], text: 'Drag Client from the list on the left onto the canvas. It stands for the people who use your system.', done: editor(({ doc }) => ofType(doc, 'client').length > 0) },
      { title: 'Add a service', target: [palette('Service'), '.react-flow'], text: 'Drag a Service to the right of the client. This is the code you would write.', done: editor(({ doc }) => ofType(doc, 'service').length > 0) },
      { title: 'Add a database', target: [palette('Relational Database'), '.react-flow'], text: 'Drag a Relational Database to the right of the service.', done: editor(({ doc }) => ofType(doc, 'relational_database').length > 0) },
      { title: 'Connect them', target: ['.react-flow'], text: 'Drag from the dot on the right edge of the client to the service, then from the service to the database.', done: editor(({ doc }) => linked(doc, 'client', 'service') && linked(doc, 'service', 'relational_database')) },
      { title: 'Send traffic', target: ['text:Simulate'], text: 'Click Simulate at the top. 500 requests a second now go through your design, and each part shows how busy it is.', done: editor((s) => s.mode === 'simulate' && s.result !== null) },
      { title: 'Find the limit', target: [RATE, '.react-flow'], text: 'Raise the arrival rate on the right until a part turns red. That part is your bottleneck: it gets more than it can handle.', done: editor(overloaded) },
    ],
    learned: 'You built a design, ran traffic through it, and found the part that gives in first. The next guide shows how to fix that.',
  },
  {
    id: 'break-and-fix',
    title: 'Break it and fix it',
    summary: 'Overload a small shop, let the simulator find the fix, then take its database down.',
    rate: 500,
    start: { open: 'design', design: () =>
      design(
        'break-and-fix',
        'Small shop',
        [part('client', 'client', 'Shoppers', 40, 160), part('lb', 'load_balancer', 'Load balancer', 290, 160, 20000, 1), part('shop', 'service', 'Shop service', 540, 160, 1000, 20), part('db', 'relational_database', 'Orders DB', 790, 160, 1500, 10)],
        [calls('client', 'lb'), calls('lb', 'shop'), calls('shop', 'db')],
      ) },
    steps: [
      { title: 'Run it', target: ['text:Simulate'], text: 'Click Simulate. With 500 requests a second, everything is fine.', done: editor((s) => s.mode === 'simulate' && s.result !== null) },
      { title: 'Break it', target: [RATE, '.react-flow'], text: 'A sale starts: set the arrival rate to 3000. The parts that cannot keep up turn red.', done: editor((s) => s.rate >= 3000 && overloaded(s)) },
      { title: 'Fix it', target: ['[data-testid="fixes"]'], text: 'Click “How do I fix this?” in the results. Every suggestion was tried in the simulator first. Apply one, and repeat until nothing is red.', done: editor((s) => s.rate >= 3000 && calm(s)) },
      { title: 'Take the database down', target: FAILURE, text: 'Under “What fails”, choose a component outage and Orders DB, then add the failure. Look at what else is affected.', done: editor((s) => down(s, 'relational_database')) },
      { title: 'Bring it back', target: ['[title="Remove"]'], text: 'Remove the failure again.', done: editor((s) => s.faults.length === 0) },
      { title: 'Remove single points of failure', target: ({ editor }) => (editor?.mode === 'edit' ? ['text:Replicas', '.react-flow'] : ['text:Edit', '[data-testid="availability"]']), text: 'A part with one copy stops everything when it fails. The results list them. Click Edit, select each one, and set its replicas to 2.', done: editor((s) => singlePoints(s.doc).length === 0) },
    ],
    learned: 'More copies helped twice: they share the load, and one can fail without stopping the system.',
  },
  {
    id: 'lose-a-zone',
    title: 'Survive losing a zone',
    summary: 'A whole data centre goes dark. See what stops, then spread your copies so nothing does.',
    rate: 400,
    start: { open: 'design', design: () =>
      design(
        'lose-a-zone',
        'Two zones',
        [part('client', 'client', 'Visitors', 20, 210), part('app', 'service', 'App service', 350, 160, 1000, 20), part('db', 'relational_database', 'Main DB', 350, 290, 1000, 10)],
        [calls('client', 'app'), calls('app', 'db')],
        [
          { id: 'region', name: 'Region 1', kind: 'region', componentIds: [], position: { x: 280, y: 40 }, size: { width: 660, height: 400 }, metadata: {} },
          { id: 'zone-a', name: 'Zone A', kind: 'zone', parentId: 'region', componentIds: ['app', 'db'], position: { x: 310, y: 100 }, size: { width: 290, height: 310 }, metadata: {} },
          { id: 'zone-b', name: 'Zone B', kind: 'zone', parentId: 'region', componentIds: [], position: { x: 625, y: 100 }, size: { width: 290, height: 310 }, metadata: {} },
        ],
      ) },
    steps: [
      { title: 'Run it', target: ['text:Simulate'], text: 'Click Simulate. Both parts run in Zone A, and all is well.', done: editor((s) => s.mode === 'simulate' && s.result !== null) },
      { title: 'Lose Zone A', target: FAILURE, text: 'Under “What fails”, choose “Lose a zone” and Zone A, then add the failure. Everything in it goes down.', done: editor((s) => lostZone(s) && gone(s, 'service')) },
      { title: 'Go back', target: ({ editor }) => (editor?.faults.length ? ['[title="Remove"]'] : ['text:Edit']), text: 'Remove the failure and click Edit.', done: editor((s) => s.faults.length === 0 && s.mode === 'edit') },
      { title: 'Spread the service', target: ({ see }) => (see('[data-testid="runs-in"]') ? ['[data-testid="runs-in"]', 'text:Replicas'] : [node('app')]), text: 'Select App service. Set its replicas to 2 and tick Zone B under “Runs in”, so one copy runs in each zone.', done: editor((s) => inTwoZones(s.doc, 'service')) },
      { title: 'Spread the database', target: [node('db'), 'text:Replicas', '[data-testid="runs-in"]'], text: 'Do the same for Main DB.', done: editor((s) => inTwoZones(s.doc, 'relational_database')) },
      { title: 'Lose Zone A again', target: ({ editor }) => (editor?.mode === 'edit' ? ['text:Simulate'] : FAILURE), text: 'Click Simulate and add the same failure. The copies in Zone B take over all the traffic.', done: editor((s) => lostZone(s) && s.result !== null && !gone(s, 'service') && !gone(s, 'relational_database')) },
    ],
    learned: 'The system survived. The copies that are left are now twice as busy, so leave them enough room for that.',
  },
]
