import { describe, expect, it } from 'vitest'
import { applyCommand, parseAalDocument, type AalDocument } from '../src/index'

const withConfig = (config: Record<string, unknown>, version = '1.2') => ({
  aalVersion: version, system: { id: 's', name: 'S' },
  components: [{ id: 'a', type: 'service', name: 'A' }, { id: 'b', type: 'service', name: 'B', config: { monthlyCostUsd: 40 } }],
  connections: [{ id: 'k', from: 'a', to: 'b', config }],
})

describe('AAL 1.2', () => {
  it.each([
    [{ retries: 2, retryBackoffMs: 0, optional: true, circuitBreaker: {} }],
    [{ circuitBreaker: { failureThreshold: 0.3, windowSeconds: 10, minimumCalls: 5, openSeconds: 2.5 } }],
  ])('accepts and keeps %j', (config) => {
    const parsed = parseAalDocument(withConfig(config))
    expect(parsed.ok && parsed.document.connections[0]!.config).toEqual(config)
  })

  it.each([
    [{ retryBackoffMs: -1 }], [{ optional: 'yes' }], [{ circuitBreaker: true }], [{ circuitBreaker: { failureThreshold: 1.5 } }], [{ circuitBreaker: { failureThreshold: 0 } }], [{ circuitBreaker: { minimumCalls: 0.5 } }],
  ])('rejects %j', (config) => expect(parseAalDocument(withConfig(config)).ok).toBe(false))

  it('still opens 1.0 and 1.1 documents, and checks edits', () => {
    for (const version of ['1.0', '1.1']) expect(parseAalDocument(withConfig({}, version)).ok).toBe(true)
    const doc = (parseAalDocument(withConfig({})) as { document: AalDocument }).document
    expect(applyCommand(doc, { op: 'updateConnection', id: 'k', patch: { config: { circuitBreaker: { openSeconds: -1 } } } }).ok).toBe(false)
    expect(applyCommand(doc, { op: 'updateConnection', id: 'k', patch: { config: { circuitBreaker: {} } } }).ok).toBe(true)
  })
})
