import { describe, it, expect } from 'vitest'
import { COMPONENT_CATALOGUE } from '@artimus/aal-spec'
import { PALETTE_GROUPS, getPresentation } from '@/editor/presentation'

describe('presentation registry', () => {
  it('palette groups cover every catalogue type exactly once, except the one a Zone box replaces', () => {
    const grouped = PALETTE_GROUPS.flatMap((g) => g.items.map((i) => i.type))
    expect(grouped.slice().sort()).toEqual(COMPONENT_CATALOGUE.map((d) => d.type).filter((t) => t !== 'availability_zone').sort())
  })

  it('every catalogue type has an icon and a category accent', () => {
    for (const def of COMPONENT_CATALOGUE) {
      const p = getPresentation(def.type, def.category)
      expect(typeof p.icon).toBe('object') // lucide icons are forwardRef objects
      expect(p.accent).toMatch(/^#/)
      expect(p.categoryLabel).toBeTruthy()
    }
  })

  it('falls back safely for an unknown type', () => {
    const p = getPresentation('not_a_real_type')
    expect(p.icon).toBeTruthy()
    expect(p.accent).toBeTruthy()
  })
})
