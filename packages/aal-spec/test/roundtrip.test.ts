import { describe, expect, it } from 'vitest'
import {
  createEmptyAalDocument,
  parseAalDocument,
  serializeAalDocument,
} from '../src/index'
import ecommerce from '../fixtures/valid/ecommerce.json'

describe('AAL parse + round-trip', () => {
  it('parses the e-commerce example with no errors', () => {
    const result = parseAalDocument(ecommerce)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.warnings).toHaveLength(0)
    expect(result.document.components).toHaveLength(6)
    expect(result.document.connections).toHaveLength(5)
    expect(result.document.scenarios).toHaveLength(1)
  })

  it('applies defaults so a minimal document is valid', () => {
    const result = parseAalDocument({
      aalVersion: '1.0',
      system: { id: 's', name: 'Minimal' },
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.document.components).toEqual([])
    expect(result.document.connections).toEqual([])
    expect(result.document.groups).toEqual([])
    expect(result.document.scenarios).toEqual([])
    expect(result.document.metadata).toEqual({})
  })

  it('fills component/connection defaults (config, metadata, connection type)', () => {
    const result = parseAalDocument({
      aalVersion: '1.0',
      system: { id: 's', name: 'Defaults' },
      components: [
        { id: 'a', type: 'service', name: 'A', position: { x: 0, y: 0 } },
        { id: 'b', type: 'cache', name: 'B', position: { x: 1, y: 1 } },
      ],
      connections: [{ id: 'c', from: 'a', to: 'b' }],
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const [a] = result.document.components
    expect(a?.config).toEqual({})
    expect(a?.metadata).toEqual({})
    expect(result.document.connections[0]?.type).toBe('synchronous')
  })

  it('round-trips without semantic loss (parse → serialize → parse)', () => {
    const first = parseAalDocument(ecommerce)
    expect(first.ok).toBe(true)
    if (!first.ok) return

    const serialized = serializeAalDocument(first.document)
    expect(typeof serialized).toBe('string')

    const second = parseAalDocument(JSON.parse(serialized))
    expect(second.ok).toBe(true)
    if (!second.ok) return

    expect(second.document).toEqual(first.document)
  })

  it('preserves unknown (forward-compatible) fields through round-trip', () => {
    const first = parseAalDocument({
      aalVersion: '1.0',
      system: { id: 's', name: 'Fwd' },
      components: [
        {
          id: 'a',
          type: 'service',
          name: 'A',
          position: { x: 0, y: 0 },
          config: { capacityRps: 100, futureKnob: 'keep-me' },
          metadata: { owner: 'team-x' },
        },
      ],
    })
    expect(first.ok).toBe(true)
    if (!first.ok) return
    expect(first.document.components[0]?.config.futureKnob).toBe('keep-me')

    const round = parseAalDocument(JSON.parse(serializeAalDocument(first.document)))
    expect(round.ok).toBe(true)
    if (!round.ok) return
    expect(round.document.components[0]?.config.futureKnob).toBe('keep-me')
  })

  it('creates an empty document for a system', () => {
    const doc = createEmptyAalDocument({ id: 'x', name: 'Empty' })
    const result = parseAalDocument(doc)
    expect(result.ok).toBe(true)
  })
})
