import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseAalDocument } from '../src'

const root = path.resolve(import.meta.dirname, '../../..')
const guide = readFileSync(path.join(root, 'LEARNME.md'), 'utf8')
const files = [...guide.matchAll(/```json\n([\s\S]*?)```/g)].map((m) => JSON.parse(m[1]!) as unknown)

describe('the AAL guide', () => {
  it('only shows complete files that can be imported', () => {
    expect(files).toHaveLength(4)
    for (const file of files) expect(parseAalDocument(file)).toMatchObject({ ok: true })
  })
  it('ends with the bundled example', () => {
    expect(files.at(-1)).toEqual(JSON.parse(readFileSync(path.join(root, 'examples/notes-app.aal.json'), 'utf8')))
  })
})
