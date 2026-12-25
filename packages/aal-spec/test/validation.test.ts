import { describe, expect, it } from 'vitest'
import { createEmptyAalDocument, parseAalDocument, validateAalDocument } from '../src/index'
import type { ValidationIssue } from '../src/index'
import duplicateIds from '../fixtures/invalid/duplicate-component-id.json'
import danglingConnection from '../fixtures/invalid/dangling-connection.json'

const codes = (issues: ValidationIssue[]) => issues.map((i) => i.code)

describe('AAL semantic validation', () => {
  it('rejects a structurally-broken document (missing system)', () => {
    const result = parseAalDocument({ aalVersion: '1.0' })
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(codes(result.errors)).toContain('AAL_SCHEMA_INVALID')
  })

  it('rejects an unsupported aalVersion', () => {
    const result = parseAalDocument({
      aalVersion: '2.0',
      system: { id: 's', name: 'Future' },
    })
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(codes(result.errors)).toContain('AAL_UNSUPPORTED_VERSION')
  })

  it('rejects duplicate component ids', () => {
    const result = parseAalDocument(duplicateIds)
    expect(result.ok).toBe(false)
    if (result.ok) return
    const issue = result.errors.find((i) => i.code === 'DUPLICATE_COMPONENT_ID')
    expect(issue).toBeDefined()
    expect(issue?.entityIds).toContain('svc')
  })

  it('rejects dangling connection endpoints', () => {
    const result = parseAalDocument(danglingConnection)
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(codes(result.errors)).toContain('DANGLING_CONNECTION_TARGET')
  })

  it('treats an unknown component type as a non-blocking warning', () => {
    const result = parseAalDocument({
      aalVersion: '1.0',
      system: { id: 's', name: 'Unknown type' },
      components: [{ id: 'x', type: 'quantum_computer', name: 'X', position: { x: 0, y: 0 } }],
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(codes(result.warnings)).toContain('UNKNOWN_COMPONENT_TYPE')
  })

  it('warns about isolated components but does not block', () => {
    const result = parseAalDocument({
      aalVersion: '1.0',
      system: { id: 's', name: 'Isolated' },
      components: [
        { id: 'a', type: 'service', name: 'A', position: { x: 0, y: 0 } },
        { id: 'b', type: 'service', name: 'B', position: { x: 1, y: 1 } },
        { id: 'lonely', type: 'cache', name: 'Lonely', position: { x: 2, y: 2 } },
      ],
      connections: [{ id: 'ab', from: 'a', to: 'b' }],
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const issue = result.warnings.find((i) => i.code === 'ISOLATED_COMPONENT')
    expect(issue?.entityIds).toContain('lonely')
  })

  it('rejects a scenario whose entry component does not exist', () => {
    const result = parseAalDocument({
      aalVersion: '1.0',
      system: { id: 's', name: 'Bad scenario' },
      components: [{ id: 'a', type: 'service', name: 'A', position: { x: 0, y: 0 } }],
      scenarios: [
        { id: 'run', name: 'Run', workload: { entryComponentId: 'nope', arrivalRatePerSec: 10 } },
      ],
    })
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(codes(result.errors)).toContain('SCENARIO_BAD_ENTRY')
  })

  it('every issue carries severity, code, message, and entityIds', () => {
    const result = parseAalDocument(danglingConnection)
    if (result.ok) throw new Error('expected failure')
    for (const issue of [...result.errors, ...result.warnings]) {
      expect(issue.severity).toMatch(/error|warning/)
      expect(issue.code.length).toBeGreaterThan(0)
      expect(issue.message.length).toBeGreaterThan(0)
      expect(Array.isArray(issue.entityIds)).toBe(true)
    }
  })
})

describe('INGEST_STALE', () => {
  it('warns about components and connections a re-ingest no longer found', () => {
    const doc = createEmptyAalDocument({ id: 's', name: 'S' })
    doc.components.push(
      { id: 'a', type: 'service', name: 'A', position: { x: 0, y: 0 }, config: {}, metadata: { ingest: { key: 'k:a', stale: true } } },
      { id: 'b', type: 'service', name: 'B', position: { x: 0, y: 0 }, config: {}, metadata: { ingest: { key: 'k:b' } } },
    )
    doc.connections.push({ id: 'ab', from: 'a', to: 'b', type: 'synchronous', config: {}, metadata: { ingest: { stale: true } } })
    const stale = validateAalDocument(doc).filter((i) => i.code === 'INGEST_STALE')
    expect(stale.map((i) => [i.severity, i.entityIds[0]])).toEqual([
      ['warning', 'a'],
      ['warning', 'ab'],
    ])
  })
})
