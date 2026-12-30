import { describe, expect, it } from 'vitest'
import { readFlows, type AalDocument } from '@artimus/aal-spec'
import { parseHash, toShared } from '@/app/router'
import { TEMPLATES } from '@/app/templates'
import { parseAalText } from '@/persistence/io'
import { createShareLink, readShareLink } from '@/share/link'
import { withoutCodeDetails } from '@/share/redact'

const baseUrl = 'https://example.test/'
const parse = (raw: unknown): AalDocument => {
  const parsed = parseAalText(JSON.stringify(raw))
  if (!parsed.ok) throw new Error(parsed.errors.map((e) => e.message).join())
  return parsed.aal
}
const payloadOf = (url: string) => {
  const route = parseHash(new URL(url).hash)
  if (route.name !== 'shared') throw new Error(`not a share link: ${url.slice(0, 80)}`)
  return route.payload
}
const pack = async (text: string) => {
  const bytes = await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()
  return `1.${Buffer.from(bytes).toString('base64url')}`
}

/** A design read from code, with something private in every place that can hold it. */
const PRIVATE = 'private-detail'
const fromCode = parse({
  aalVersion: '1.2',
  system: { id: 's', name: 'Shop' },
  components: [
    { id: 'api', type: 'service', name: 'Orders API', metadata: { source: { file: `${PRIVATE}.py`, line: 3, detector: 'source', confidence: 1, evidence: PRIVATE }, ingest: { key: PRIVATE, stale: true, detectedType: PRIVATE }, code: { file: PRIVATE }, schedules: [{ name: 'cleanup', timing: 'every hour', file: PRIVATE }], [PRIVATE]: PRIVATE } },
    { id: 'db', type: 'relational_database', name: 'Orders DB' },
  ],
  connections: [{ id: 'k', from: 'api', to: 'db', metadata: { source: { file: PRIVATE, line: 1 }, calls: [{ label: PRIVATE, file: PRIVATE, line: 1 }], unreached: true } }],
  scenarios: [{ id: 'peak', name: 'Peak', workload: { entryComponentId: 'api', arrivalRatePerSec: 5 }, metadata: { note: PRIVATE } }],
  metadata: {
    [PRIVATE]: PRIVATE,
    flows: [{ id: `${PRIVATE}#GET /orders`, kind: 'http', name: 'GET /orders', method: 'GET', path: '/orders', entry: 'api', description: PRIVATE, file: PRIVATE, line: 9, steps: [{ from: 'api', to: 'db', label: 'select', in: PRIVATE, query: { kind: 'sql', text: `select ${PRIVATE}` }, file: PRIVATE, line: 12 }] }],
  },
})

describe('share links', () => {
  it.each(TEMPLATES.map((t) => [t.title, t] as const))('%s fits in a link and opens unchanged', async (_title, template) => {
    const doc = parse(template.raw)
    const link = await createShareLink(doc, { baseUrl })
    expect(link.tooLong).toBe(false)
    expect(link.url).toMatch(/^https:\/\/example\.test\/#\/share\/1\.[\w-]+$/)
    expect(await readShareLink(payloadOf(link.url))).toEqual(withoutCodeDetails(doc))
  })

  it('leaves out code locations and unknown metadata, and keeps what the diagram shows', async () => {
    const doc = await readShareLink(payloadOf((await createShareLink(fromCode, { baseUrl })).url))
    expect(JSON.stringify(doc)).not.toContain(PRIVATE)
    expect(doc.components[0]!.metadata).toEqual({ schedules: [{ name: 'cleanup', timing: 'every hour' }], ingest: { stale: true } })
    expect(doc.connections[0]!.metadata).toEqual({ unreached: true, ingest: {} })
    expect(readFlows(doc)).toMatchObject([{ name: 'GET /orders', path: '/orders', steps: [{ from: 'api', to: 'db', label: 'select' }] }])
    expect(doc.scenarios[0]!.name).toBe('Peak')
  })

  it('keeps code locations when asked to', async () => {
    const link = await createShareLink(fromCode, { baseUrl, includeCode: true })
    expect(await readShareLink(payloadOf(link.url))).toEqual(fromCode)
  })

  it('shares decision notes only when asked to', async () => {
    const decision = { reason: 'Needs transactions' }
    const doc = { ...fromCode, components: fromCode.components.map((c) => ({ ...c, metadata: { ...c.metadata, decision } })) }
    for (const includeCode of [true, false]) {
      const without = await readShareLink(payloadOf((await createShareLink(doc, { baseUrl, includeCode })).url))
      expect(JSON.stringify(without)).not.toContain('Needs transactions')
      const withNotes = await readShareLink(payloadOf((await createShareLink(doc, { baseUrl, includeCode, includeDecisions: true })).url))
      expect(withNotes.components.map((c) => c.metadata.decision)).toEqual([decision, decision])
    }
  })

  it('never puts classes and methods into a link', async () => {
    const doc = { ...fromCode, metadata: { ...fromCode.metadata, codeMap: { version: 1, services: [{ components: ['api'], language: 'java', units: [] }] } } }
    for (const includeCode of [true, false]) {
      const link = await createShareLink(doc, { baseUrl, includeCode })
      expect((await readShareLink(payloadOf(link.url))).metadata).not.toHaveProperty('codeMap')
    }
  })

  it('says when a design is too large for a link', async () => {
    const noise = Array.from({ length: 900 }, (_, i) => ({ ...fromCode.components[1]!, id: `c${i}`, name: `Part ${Math.sin(i) * 1e9}` }))
    expect((await createShareLink({ ...fromCode, components: [...fromCode.components, ...noise] }, { baseUrl })).tooLong).toBe(true)
  })

  it('refuses damaged, foreign, and invalid links with a clear message', async () => {
    const good = payloadOf((await createShareLink(fromCode, { baseUrl })).url)
    await expect(readShareLink(good.slice(0, -20))).rejects.toThrow(/damaged or incomplete/)
    await expect(readShareLink('1.%%%')).rejects.toThrow(/damaged or incomplete/)
    await expect(readShareLink('9.abc')).rejects.toThrow(/different version/)
    await expect(readShareLink(await pack('{"hello":1}'))).rejects.toThrow(/valid design/)
    await expect(readShareLink(await pack('not json'))).rejects.toThrow(/valid design/)
  })

  it('stops unpacking a small link that expands to a huge one', async () => {
    const bomb = await pack(' '.repeat(20_000_000))
    expect(bomb.length).toBeLessThan(30_000)
    await expect(readShareLink(bomb)).rejects.toThrow(/damaged or incomplete/)
  })

  it('has its own route', () => {
    expect(parseHash(toShared('1.ab-_'))).toEqual({ name: 'shared', payload: '1.ab-_' })
  })
})
