import { describe, expect, it } from 'vitest'
import { createEmptyAalDocument } from '@artimus/aal-spec'
import { changedText, withCodeNotes, withoutCodeNotes } from '../src/editor/text-edit'

describe('the text beside the diagram', () => {
  it('leaves out what was read from code and puts it back', () => {
    const doc = createEmptyAalDocument({ id: 's', name: 'S' })
    doc.metadata = { flows: [{ id: 'f' }], codeMap: { classes: [] }, note: 'kept' }
    const { shown, hidden } = withoutCodeNotes(doc)
    expect(shown.metadata).toEqual({ note: 'kept' })
    expect(hidden.names).toEqual(['API paths', 'classes'])
    expect(withCodeNotes({ ...shown, metadata: { note: 'new' } }, hidden).metadata).toEqual({ ...doc.metadata, note: 'new' })
    expect(withoutCodeNotes(createEmptyAalDocument({ id: 's', name: 'S' })).hidden.names).toEqual([])
  })
  it('does not call another order of keys a change', () => {
    const doc = createEmptyAalDocument({ id: 's', name: 'S' })
    expect(changedText(doc, { ...doc, system: { name: 'S', id: 's' } })).toBe(false)
    expect(changedText(doc, { ...doc, system: { name: 'T', id: 's' } })).toBe(true)
  })
})
