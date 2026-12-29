import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { readFlows } from '@artimus/aal-spec'
import { parseAalText } from '../src/persistence/io'

const ROOT = path.resolve(import.meta.dirname, '../../../examples/from-code')
const files = readdirSync(ROOT, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.aal.json'))

describe('published diagrams made from code', () => {
  it('has the six services of the sample shop', () => expect(files.filter((f) => f.startsWith('retail-shop'))).toHaveLength(6))
  it.each(files)('%s opens, has paths, and names no folder of the machine it was made on', (file) => {
    const text = readFileSync(path.join(ROOT, file), 'utf8')
    const result = parseAalText(text)
    expect(result.ok).toBe(true)
    if (result.ok) expect(readFlows(result.aal).length).toBeGreaterThan(0)
    expect(text).not.toMatch(/\/Users\/|\/home\//)
  })
})
