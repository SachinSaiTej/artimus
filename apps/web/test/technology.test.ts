import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { COMPONENT_CATALOGUE, parseAalDocument, PRODUCTS, technologies, type AalDocument } from '@artimus/aal-spec'
import { toStructurizr } from '../src/formats/structurizr'
import { documentToGraph } from '../src/editor/aal-mapping'
import { cloudNote, logoUrl, otherClouds, withRecovery, withTechnology, WITHOUT_LOGO } from '../src/editor/technology'
import { withoutCodeDetails } from '../src/share/redact'

const design = (extra: object = {}): AalDocument => {
  const parsed = parseAalDocument({
    aalVersion: '1.5', system: { id: 's', name: 'S' }, cloud: 'azure',
    components: [
      { id: 'bus', type: 'message_queue', product: 'rabbitmq', name: 'Bus' },
      { id: 'db', type: 'relational_database', name: 'DB', metadata: { provider: 'postgres:16' } },
      { id: 'user', type: 'client', name: 'User' },
    ],
    ...extra,
  })
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors))
  return parsed.document
}

describe('products and clouds on the diagram', () => {
  it('has a logo file for every cloud service', () => {
    const ids = new Set(PRODUCTS.flatMap((p) => Object.values(p.services).map((s) => s.id)))
    for (const cloud of ['aws', 'gcp', 'azure'] as const) {
      const doc = design({ cloud, components: COMPONENT_CATALOGUE.map((d) => ({ id: d.type, type: d.type, name: d.type })) })
      for (const t of technologies(doc).values()) for (const s of t.services) ids.add(s.id)
    }
    const missing = [...ids].filter((id) => !existsSync(fileURLToPath(new URL(`../public${logoUrl(id)}`, import.meta.url))))
    expect(missing).toEqual([...WITHOUT_LOGO])
  })

  it('names what is decided and leaves the rest alone', () => {
    const doc = design()
    const [bus, db, user] = withTechnology(documentToGraph(doc).nodes, technologies(doc)).map((n) => n.data.technology)
    expect(bus).toEqual({ label: 'RabbitMQ' })
    expect(db).toEqual({ label: 'Azure Database for PostgreSQL', logo: '/clouds/azure/postgresql.svg' })
    expect(user).toBeUndefined()
    expect(cloudNote(technologies(doc).get('bus')!)).toContain('Azure has no service of its own')
    expect(otherClouds(doc)).toEqual(['Azure'])
    expect(otherClouds(design({ cloud: 'aws' }))).toEqual([])
  })

  it('says where a standby copy took over', () => {
    const nodes = withRecovery(documentToGraph(design()).nodes, [{ componentId: 'db', name: 'DB', standby: { regionId: 'us', regionName: 'US', switchSeconds: 1 }, lostDataSeconds: 1 }])
    expect(nodes.map((n) => n.data.runsIn?.label)).toEqual([undefined, 'now in US', undefined])
  })

  it('exports the product to C4, and shares a chosen product but not one read from the code', () => {
    expect(toStructurizr(design())).toContain('container "Bus" "" "RabbitMQ" "Queue"')
    const shared = technologies(withoutCodeDetails(design()))
    expect([shared.get('bus')!.label, shared.get('db')!.label]).toEqual(['RabbitMQ', 'Azure SQL Database'])
  })
})
