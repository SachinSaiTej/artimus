import { describe, expect, it } from 'vitest'
import { parseAalDocument, type AalDocument } from '@artimus/aal-spec'
import { chartToDocument, parseMermaid, toMermaid, type MermaidChart } from '../src/formats/mermaid'
import { toStructurizr } from '../src/formats/structurizr'
import sample from '../src/assets/ecommerce-checkout.aal.json'
import { TEMPLATES } from '../src/app/templates'

const design = (raw: unknown): AalDocument => {
  const result = parseAalDocument(raw)
  if (!result.ok) throw new Error('bad example')
  return result.document
}
const chart = (text: string): MermaidChart => {
  const result = parseMermaid(text)
  if (!result.ok) throw new Error(result.error)
  return result.chart
}
const links = (c: MermaidChart) => c.edges.map((e) => `${e.from} ${{ synchronous: '->', asynchronous: '~>', replication: '=>' }[e.type]} ${e.to}${e.label ? `: ${e.label}` : ''}`)
const shape = (d: AalDocument) => {
  const names = new Map(d.components.map((c) => [c.id, c.name]))
  return { parts: d.components.map((c) => `${c.type} ${c.name}`).sort(), links: d.connections.map((k) => `${names.get(k.from)} ${k.type} ${names.get(k.to)} ${k.protocol ?? ''}`).sort(), places: d.groups.filter((g) => g.kind).map((g) => `${g.kind} ${g.name}: ${g.componentIds.map((id) => names.get(id)).sort()}`).sort() }
}

describe('Mermaid', () => {
  it('comes back as it went out', () => {
    for (const raw of [sample, ...TEMPLATES.map((t) => t.raw)]) {
      const doc = design(raw)
      expect(chart(toMermaid(doc)).title).toBe(doc.system.name)
      expect(shape(chartToDocument(chart(toMermaid(doc)), doc.system.name, new Map()))).toEqual(shape(doc))
    }
  })
  it('keeps odd names, regions, and zones', () => {
    const doc = design(sample)
    doc.components[0]!.name = 'A "quoted" <b>name</b>; & [more] #1 | end'
    doc.groups = [
      { id: 'r', name: 'us-east-1', kind: 'region', componentIds: [], metadata: {} },
      { id: 'z', name: 'Zone A', kind: 'zone', parentId: 'r', componentIds: [doc.components[1]!.id], metadata: {} },
    ]
    const back = chartToDocument(chart(toMermaid(doc)), 'x', new Map())
    expect(shape(back)).toEqual(shape(doc))
    expect(back.groups.find((g) => g.kind === 'zone')!.parentId).toBe(back.groups.find((g) => g.kind === 'region')!.id)
    expect(parseAalDocument(back).ok).toBe(true)
  })
  it('reads every way to draw a line', () => {
    expect(links(chart('graph TD; A-->B; B---C\nC-.->D\nD==>E\nE-- asks -->F\nF-->|HTTP|G\nG-. later .->H\nH<-->I\nI --> J & K\nJ -->|"a | b"| L --> M'))).toEqual(['A -> B', 'B -> C', 'C ~> D', 'D => E', 'E -> F: asks', 'F -> G: HTTP', 'G ~> H: later', 'H -> I', 'I -> H', 'I -> J', 'I -> K', 'J -> L: a | b', 'L -> M'])
  })
  it('guesses types from class, name, and shape, and says why', () => {
    const { nodes } = chart('flowchart LR\n u((User)) --> gw{{API Gateway}} --> o[Orders]\n o --> pg[(Main store)] & r[(Redis)] & k[[Kafka]]\n o --> w[fulfilment-worker]\n x[Thing]:::cdn\n s@{ shape: cyl, label: "Ledger" }')
    expect(nodes.map((n) => `${n.name}: ${n.type}, ${n.because}`)).toEqual([
      'User: client, the name says “User”', 'API Gateway: api_gateway, the name says “API Gateway”', 'Orders: service, nothing points to a type', 'Main store: relational_database, drawn as a cylinder',
      'Redis: cache, the name says “Redis”', 'Kafka: event_stream, the name says “Kafka”', 'fulfilment-worker: worker, the name says “worker”', 'Thing: cdn, given in the file', 'Ledger: relational_database, drawn as a cylinder',
    ])
    expect(nodes.filter((n) => !n.sure).map((n) => n.name)).toEqual(['Orders'])
  })
  it('ignores styling, names what it cannot read, and takes a block out of Markdown', () => {
    const c = chart('# Doc\n```mermaid\n%% note\nflowchart LR\n  classDef red fill:#f00\n  A --> B\n  style A fill:#fff\n  ??? what\n  subgraph one [Backend]\n    B --> C\n  end\n  A --> one\n```\nmore')
    expect(links(c)).toEqual(['A -> B', 'B -> C'])
    expect(c.frames).toEqual([{ id: 'one', name: 'Backend', kind: null }])
    expect(c.skipped).toEqual(['??? what', 'A → one: one end is a group, not a box'])
  })
  it('refuses what is not a flowchart, and huge input quickly', () => {
    expect(parseMermaid('sequenceDiagram\nA->>B: hi')).toEqual({ ok: false, error: 'Only flowcharts can be imported. This starts with “sequenceDiagram”.' })
    expect(parseMermaid('  ').ok).toBe(false)
    expect(parseMermaid('x'.repeat(400_000)).ok).toBe(false)
    const start = Date.now()
    for (const evil of ['A' + '-'.repeat(90_000), 'A-- ' + 'b '.repeat(40_000), 'A[' + '"'.repeat(90_000), 'A' + ' '.repeat(90_000) + 'B', 'A-. ' + '.'.repeat(90_000), `A["${'<'.repeat(90_000)}"]`]) parseMermaid(`flowchart LR\n${evil}`)
    expect(Date.now() - start).toBeLessThan(4000)
  })
})

describe('Structurizr DSL', () => {
  it('writes people, containers, outside systems, and relations', () => {
    const doc = design(sample)
    doc.system.description = 'Says "hi"\nto you'
    doc.components[1]!.metadata.outside = true
    const dsl = toStructurizr(doc)
    expect(dsl).toMatch(/^workspace "E-commerce Checkout" "Says \\"hi\\" to you" \{/)
    expect(dsl).toContain('= person "Web / Mobile Client"')
    expect(dsl).toContain('= softwareSystem "CDN" "" "External"')
    expect(dsl).toContain('= container "Orders DB" "" "Relational Database" "Database"')
    expect(dsl).toMatch(/c\d -> c\d "Sends to" ".*" "Asynchronous"/)
    expect([...dsl].filter((c) => c === '{').length).toBe([...dsl].filter((c) => c === '}').length)
  })
  it('gives parts with the same name different ones', () => {
    const doc = design(sample)
    for (const c of doc.components) c.name = 'Same'
    const names = [...toStructurizr(doc).matchAll(/= (?:container|person) "([^"]+)"/g)].map((m) => m[1])
    expect(new Set(names).size).toBe(doc.components.length)
  })
})
