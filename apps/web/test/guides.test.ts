import { describe, expect, it } from 'vitest'
import { applyCommand, checkAalDocument, createComponent, parseAalDocument, type AalCommand, type AalDocument } from '@artimus/aal-spec'
import { possibleFixes, simulateWorkload, type Fault } from '@artimus/simulation-engine'
import { FEATURES, GUIDES, isGuide } from '../src/guides/catalog'
import { placeCard } from '../src/guides/find'
import type { EditorState, Guide } from '../src/guides/types'
import { parseHash } from '../src/app/router'

const start = (g: Guide): AalDocument => {
  if (g.start.open !== 'design') throw new Error('Not a design of its own')
  return g.start.design()
}

/** Plays a guide on a small design the way its steps describe it, and reports how far that got. */
function play(id: string) {
  const w = GUIDES.find((x) => x.id === id)!
  let doc = start(w)
  let mode: EditorState['mode'] = 'edit'
  let rate = w.rate!
  let faults: Fault[] = []
  const state = (): EditorState => {
    const client = doc.components.find((c) => c.type === 'client')
    return { doc, mode, rate, faults, result: mode === 'simulate' && client ? simulateWorkload(doc, { entryComponentId: client.id, arrivalRatePerSec: rate }, { faults }) : null }
  }
  let at = 0
  const advance = () => {
    while (at < w.steps.length && w.steps[at]!.done?.({ editor: state(), see: () => false, value: () => '' })) at++
    return at
  }
  const edit = (...commands: AalCommand[]) => {
    const result = applyCommand(doc, { op: 'batch', commands })
    if (!result.ok) throw new Error(result.issues[0]!.message)
    doc = result.doc
  }
  return { w, advance, edit, state, simulate: () => void (mode = 'simulate'), design: () => void (mode = 'edit'), setRate: (r: number) => void (rate = r), fail: (f: Fault[]) => void (faults = f), doc: (): AalDocument => doc }
}

describe('the Features page', () => {
  it('names every feature once, and each opens at its own address', () => {
    const ids = FEATURES.flatMap((g) => g.features.map((f) => f.id))
    expect(new Set(ids).size).toBe(ids.length)
    for (const g of GUIDES) expect(parseHash(`#/learn/${g.id}`)).toEqual({ name: 'learn', guideId: g.id })
    expect(parseHash('#/features')).toEqual({ name: 'features' })
    for (const f of FEATURES.flatMap((g) => g.features)) expect(isGuide(f) ? f.steps.length : f.how.length, f.id).toBeGreaterThan(1)
  })

  it('starts from valid designs', () => {
    for (const g of GUIDES) {
      if (g.start.open !== 'design') continue
      const doc = g.start.design()
      expect(parseAalDocument(doc).ok, g.id).toBe(true)
      expect(checkAalDocument(doc).filter((i) => i.severity === 'error')).toEqual([])
    }
  })
})

describe('where the card goes', () => {
  const screen = { width: 1440, height: 900 }
  const card = { width: 330, height: 200 }
  it('sits beside the target, on the side with room, and stays on screen', () => {
    expect(placeCard([{ x: 100, y: 300, width: 200, height: 40 }], card, screen)).toEqual({ x: 316, y: 220 })
    expect(placeCard([{ x: 1300, y: 10, width: 100, height: 30 }], card, screen)).toEqual({ x: 954, y: 16 })
  })
  it('does not cover any target when there is a free place', () => {
    const targets = [{ x: 0, y: 60, width: 230, height: 800 }, { x: 240, y: 60, width: 700, height: 800 }]
    expect(placeCard(targets, card, screen).x).toBeGreaterThanOrEqual(940)
  })
  it('goes to the bottom without a target', () => {
    expect(placeCard([], card, screen)).toEqual({ x: 555, y: 684 })
  })
})

describe('the first guides', () => {
  it('first design', () => {
    const p = play('first-design')
    expect(p.advance()).toBe(0)
    const add = (type: string) => p.edit({ op: 'addComponent', component: createComponent(type, { x: 0, y: 0 }, type) })
    add('client')
    expect(p.advance()).toBe(1)
    add('service')
    add('relational_database')
    expect(p.advance()).toBe(3)
    const link = (from: string, to: string) => p.edit({ op: 'connect', connection: { id: from + to, from, to, type: 'synchronous', config: {}, metadata: {} } })
    link('client', 'service')
    expect(p.advance()).toBe(3)
    link('service', 'relational_database')
    expect(p.advance()).toBe(4)
    p.simulate()
    expect(p.advance()).toBe(5)
    p.setRate(1100)
    expect(p.advance()).toBe(6)
  })

  it('break it and fix it, with the fixes the simulator suggests', () => {
    const p = play('break-and-fix')
    p.simulate()
    expect(p.advance()).toBe(1)
    p.setRate(3000)
    expect(p.advance()).toBe(2)
    const workload = { entryComponentId: 'client', arrivalRatePerSec: 3000 }
    for (let i = 0; i < 4 && p.advance() === 2; i++) {
      const result = p.state().result!
      p.edit(...possibleFixes(p.doc(), workload, result).find((f) => /cop(y|ies)|replica/i.test(f.title))!.commands)
    }
    expect(p.advance()).toBe(3)
    p.fail([{ kind: 'component_outage', targetId: 'db' }])
    expect(p.advance()).toBe(4)
    p.fail([])
    expect(p.advance()).toBe(5)
    p.design()
    p.edit({ op: 'updateComponent', id: 'lb', patch: { config: { replicas: 2 } } })
    expect(p.advance()).toBe(6)
  })

  it('survive losing a zone', () => {
    const p = play('lose-a-zone')
    expect(p.advance()).toBe(0)
    p.simulate()
    expect(p.advance()).toBe(1)
    p.fail([{ kind: 'zone_outage', targetId: 'zone-a' }])
    expect(p.advance()).toBe(2)
    p.fail([])
    expect(p.advance()).toBe(2)
    p.design()
    expect(p.advance()).toBe(3)
    for (const id of ['app', 'db']) p.edit({ op: 'updateComponent', id, patch: { config: { replicas: 2 } } }, { op: 'placeComponent', id, groupIds: ['zone-a', 'zone-b'] })
    expect(p.advance()).toBe(5)
    p.simulate()
    p.fail([{ kind: 'zone_outage', targetId: 'zone-a' }])
    expect(p.advance()).toBe(6)
    expect(p.state().result!.components.every((c) => c.status !== 'overloaded')).toBe(true)
  })
})
