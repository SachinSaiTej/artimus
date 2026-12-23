import { describe, expect, it } from 'vitest'
import { createEmptyAalDocument } from '@artimus/aal-spec'
import { exportArchitectureJson, exportFileName, parseAalText } from '@/persistence'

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

describe('exportFileName', () => {
  const withSystem = (name: string, id = 'sys') => createEmptyAalDocument({ id, name })

  it('slugifies the system name', () => {
    expect(exportFileName(withSystem('E-commerce Checkout (sample)'))).toBe('e-commerce-checkout-sample.aal.json')
  })

  it('strips diacritics and collapses punctuation', () => {
    expect(exportFileName(withSystem('  Café // Orders__API!! '))).toBe('cafe-orders-api.aal.json')
  })

  it('falls back to the system id, then to a generic name', () => {
    expect(exportFileName(withSystem('', 'url-shortener'))).toBe('url-shortener.aal.json')
    expect(exportFileName(withSystem('!!!', '***'))).toBe('architecture.aal.json')
  })

  it('caps very long names', () => {
    expect(exportFileName(withSystem('x'.repeat(200)))).toBe(`${'x'.repeat(80)}.aal.json`)
  })
})
