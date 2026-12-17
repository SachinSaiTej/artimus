import { describe, it, expect } from 'vitest'
import { parseHash, toDashboard, toEditor } from '@/app/router'

describe('hash router', () => {
  it('parses the dashboard route from empty / root hashes', () => {
    expect(parseHash('')).toEqual({ name: 'dashboard' })
    expect(parseHash('#/')).toEqual({ name: 'dashboard' })
    expect(parseHash('#/unknown/path')).toEqual({ name: 'dashboard' })
  })

  it('parses an editor route with its architecture id', () => {
    expect(parseHash('#/architectures/arch_123')).toEqual({
      name: 'editor',
      architectureId: 'arch_123',
    })
  })

  it('builds hrefs', () => {
    expect(toDashboard()).toBe('#/')
    expect(toEditor('arch_9')).toBe('#/architectures/arch_9')
  })

  it('round-trips an id through toEditor → parseHash', () => {
    const id = 'arch_7f3a-21'
    const route = parseHash(toEditor(id))
    expect(route).toEqual({ name: 'editor', architectureId: id })
  })

  it('decodes an encoded id segment', () => {
    const route = parseHash('#/architectures/a%20b')
    expect(route).toEqual({ name: 'editor', architectureId: 'a b' })
  })
})
