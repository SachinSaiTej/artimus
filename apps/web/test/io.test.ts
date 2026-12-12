import { describe, expect, it } from 'vitest'
import { createEmptyAalDocument } from '@artimus/aal-spec'
import { exportArchitectureJson, parseAalText } from '@/persistence'

describe('AAL import/export IO', () => {
  it('exports a document to JSON that re-imports equivalently', () => {
    const doc = createEmptyAalDocument({ id: 'sys', name: 'Export Test' })
    const json = exportArchitectureJson(doc)
    const result = parseAalText(json)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.aal).toEqual(doc)
  })

  it('fails cleanly on malformed JSON', () => {
    const result = parseAalText('{ not json ')
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.errors[0]?.code).toBe('INVALID_JSON')
  })

  it('fails with AAL validation errors on structurally-invalid input', () => {
    const result = parseAalText(JSON.stringify({ aalVersion: '1.0' })) // no system
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.errors.some((e) => e.code === 'AAL_SCHEMA_INVALID')).toBe(true)
  })

  it('imports a valid document and surfaces warnings (unknown type)', () => {
    const result = parseAalText(
      JSON.stringify({
        aalVersion: '1.0',
        system: { id: 's', name: 'Warns' },
        components: [{ id: 'x', type: 'quantum_thing', name: 'X', position: { x: 0, y: 0 } }],
      }),
    )
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.warnings.some((w) => w.code === 'UNKNOWN_COMPONENT_TYPE')).toBe(true)
  })
})
