/**
 * Three short lessons inside the editor. A walkthrough is an ordinary design that names
 * its lesson in `metadata.walkthrough`. Each step looks at the design and the simulator,
 * and is done when the thing it asks for is there, however the user got there.
 */
import { AAL_VERSION, placements, type AalComponent, type AalConnection, type AalDocument } from '@artimus/aal-spec'
import { computeAvailability, lostPlaces, type Fault, type SimulationResult } from '@artimus/simulation-engine'

export interface WalkState {
  doc: AalDocument
  mode: 'edit' | 'simulate'
  rate: number
  /** The last result; only meaningful while simulating. */
  result: SimulationResult | null
  faults: Fault[]
}

export interface WalkStep {
  title: string
  text: string
  done: (state: WalkState) => boolean
}

export interface Walkthrough {
  id: string
  title: string
  summary: string
  /** Requests per second when the simulator is first opened. */
  rate: number
  start: () => AalDocument
  steps: WalkStep[]
  /** Shown at the end. */
  learned: string
}

const ofType = (doc: AalDocument, type: string) => doc.components.filter((c) => c.type === type)
const linked = (doc: AalDocument, from: string, to: string) => {
  const typeOf = new Map(doc.components.map((c) => [c.id, c.type]))
  return doc.connections.some((k) => typeOf.get(k.from) === from && typeOf.get(k.to) === to)
}
const overloaded = ({ mode, result }: WalkState) => mode === 'simulate' && (result?.components.some((c) => c.status === 'overloaded') ?? false)
const calm = (s: WalkState) => s.mode === 'simulate' && s.result !== null && !overloaded(s)
const down = ({ doc, faults }: WalkState, type: string) => faults.some((f) => f.kind === 'component_outage' && ofType(doc, type).some((c) => c.id === f.targetId))
const lostZone = ({ mode, faults }: WalkState) => mode === 'simulate' && faults.some((f) => f.kind === 'zone_outage')
/** Every copy of it was in a place that is gone. */
const gone = ({ doc, faults }: WalkState, type: string) => {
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
  system: { id: `walkthrough-${id}`, name },
  components,
  connections,
  groups,
  scenarios: [],
  metadata: { walkthrough: id },
})

export const WALKTHROUGHS: readonly Walkthrough[] = [
  {
    id: 'first-design',
    title: 'Build your first design',
    summary: 'Put three parts on the canvas, connect them, and send traffic through.',
    rate: 500,
    start: () => design('first-design', 'My first design', [], []),
    steps: [
      { title: 'Add a client', text: 'Drag Client from the list on the left onto the canvas. It stands for the people who use your system.', done: ({ doc }) => ofType(doc, 'client').length > 0 },
      { title: 'Add a service', text: 'Drag a Service to the right of the client. This is the code you would write.', done: ({ doc }) => ofType(doc, 'service').length > 0 },
      { title: 'Add a database', text: 'Drag a Relational Database to the right of the service.', done: ({ doc }) => ofType(doc, 'relational_database').length > 0 },
      { title: 'Connect them', text: 'Drag from the dot on the right edge of the client to the service, then from the service to the database.', done: ({ doc }) => linked(doc, 'client', 'service') && linked(doc, 'service', 'relational_database') },
      { title: 'Send traffic', text: 'Click Simulate at the top. 500 requests a second now go through your design, and each part shows how busy it is.', done: (s) => s.mode === 'simulate' && s.result !== null },
      { title: 'Find the limit', text: 'Raise the arrival rate on the right until a part turns red. That part is your bottleneck: it gets more than it can handle.', done: overloaded },
    ],
    learned: 'You built a design, ran traffic through it, and found the part that gives in first. The next walkthrough shows how to fix that.',
  },
  {
    id: 'break-and-fix',
    title: 'Break it and fix it',
    summary: 'Overload a small shop, let the simulator find the fix, then take its database down.',
    rate: 500,
    start: () =>
      design(
        'break-and-fix',
        'Small shop',
        [part('client', 'client', 'Shoppers', 40, 160), part('lb', 'load_balancer', 'Load balancer', 290, 160, 20000, 1), part('shop', 'service', 'Shop service', 540, 160, 1000, 20), part('db', 'relational_database', 'Orders DB', 790, 160, 1500, 10)],
        [calls('client', 'lb'), calls('lb', 'shop'), calls('shop', 'db')],
      ),
    steps: [
      { title: 'Run it', text: 'Click Simulate. With 500 requests a second, everything is fine.', done: (s) => s.mode === 'simulate' && s.result !== null },
      { title: 'Break it', text: 'A sale starts: set the arrival rate to 3000. The parts that cannot keep up turn red.', done: (s) => s.rate >= 3000 && overloaded(s) },
      { title: 'Fix it', text: 'Click “How do I fix this?” in the results. Every suggestion was tried in the simulator first. Apply one, and repeat until nothing is red.', done: (s) => s.rate >= 3000 && calm(s) },
      { title: 'Take the database down', text: 'Under “What fails”, choose a component outage and Orders DB, then add the failure. Look at what else is affected.', done: (s) => down(s, 'relational_database') },
      { title: 'Bring it back', text: 'Remove the failure again.', done: (s) => s.faults.length === 0 },
      { title: 'Remove single points of failure', text: 'A part with one copy stops everything when it fails. The results list them. Click Edit, select each one, and set its replicas to 2.', done: (s) => singlePoints(s.doc).length === 0 },
    ],
    learned: 'More copies helped twice: they share the load, and one can fail without stopping the system.',
  },
  {
    id: 'lose-a-zone',
    title: 'Survive losing a zone',
    summary: 'A whole data centre goes dark. See what stops, then spread your copies so nothing does.',
    rate: 400,
    start: () =>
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
      ),
    steps: [
      { title: 'Lose Zone A', text: 'Click Simulate. Under “What fails”, choose “Lose a zone” and Zone A, then add the failure. Everything in it goes down.', done: (s) => lostZone(s) && gone(s, 'service') },
      { title: 'Go back', text: 'Remove the failure and click Edit.', done: (s) => s.faults.length === 0 && s.mode === 'edit' },
      { title: 'Spread the service', text: 'Select App service. Set its replicas to 2 and tick Zone B under “Runs in”, so one copy runs in each zone.', done: (s) => inTwoZones(s.doc, 'service') },
      { title: 'Spread the database', text: 'Do the same for Main DB.', done: (s) => inTwoZones(s.doc, 'relational_database') },
      { title: 'Lose Zone A again', text: 'Click Simulate and add the same failure. The copies in Zone B take over all the traffic.', done: (s) => lostZone(s) && s.result !== null && !gone(s, 'service') && !gone(s, 'relational_database') },
    ],
    learned: 'The system survived. The copies that are left are now twice as busy, so leave them enough room for that.',
  },
]

export function walkthroughOf(doc: AalDocument | null): Walkthrough | undefined {
  const id = doc?.metadata.walkthrough
  return WALKTHROUGHS.find((w) => w.id === id)
}
