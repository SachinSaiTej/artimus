import { describe, it, expect } from 'vitest'
import { validateAalDocument } from '@artimus/aal-spec'
import { parseAalText } from '@/persistence/io'
import sample from '@/assets/ecommerce-checkout.aal.json'

describe('bundled sample architecture', () => {
  it('parses cleanly through the import boundary', () => {
    const result = parseAalText(JSON.stringify(sample))
    expect(result.ok).toBe(true)
  })

  it('is a valid AAL document with content to demo', () => {
    const result = parseAalText(JSON.stringify(sample))
    if (!result.ok) throw new Error('sample failed to parse')
    const issues = validateAalDocument(result.aal)
    expect(issues.filter((i) => i.severity === 'error')).toEqual([])
    expect(result.aal.components.length).toBeGreaterThan(0)
    expect(result.aal.connections.length).toBeGreaterThan(0)
    expect(result.aal.system.name).toBeTruthy()
  })
})
