import { describe, expect, it } from 'vitest'
import { applyCommand, checkAalDocument, createComponent, parseAalDocument, type AalCommand, type AalDocument } from '@artimus/aal-spec'
import { possibleFixes, simulateWorkload, type Fault } from '@artimus/simulation-engine'
import { WALKTHROUGHS, walkthroughOf, type WalkState } from '../src/walkthroughs/walkthroughs'

/** Plays a walkthrough the way its steps describe it, and reports how far that got. */
function play(id: string) {
  const w = WALKTHROUGHS.find((x) => x.id === id)!
  let doc = w.start()
  let mode: WalkState['mode'] = 'edit'
  let rate = w.rate
  let faults: Fault[] = []
  const state = (): WalkState => {
    const client = doc.components.find((c) => c.type === 'client')
    return { doc, mode, rate, faults, result: mode === 'simulate' && client ? simulateWorkload(doc, { entryComponentId: client.id, arrivalRatePerSec: rate }, { faults }) : null }
  }
  let at = 0
  const advance = () => {
    while (at < w.steps.length && w.steps[at]!.done(state())) at++
    return at
  }
  const edit = (...commands: AalCommand[]) => {
    const result = applyCommand(doc, { op: 'batch', commands })
    if (!result.ok) throw new Error(result.issues[0]!.message)
    doc = result.doc
  }
  return { w, advance, edit, state, simulate: () => void (mode = 'simulate'), design: () => void (mode = 'edit'), setRate: (r: number) => void (rate = r), fail: (f: Fault[]) => void (faults = f), doc: (): AalDocument => doc }
}

describe('walkthroughs', () => {
  it('start from valid designs that name their lesson', () => {
    for (const w of WALKTHROUGHS) {
      const doc = w.start()
      expect(parseAalDocument(doc).ok, w.id).toBe(true)
      expect(checkAalDocument(doc).filter((i) => i.severity === 'error')).toEqual([])
      expect(walkthroughOf(doc)).toBe(w)
    }
  })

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
    p.fail([{ kind: 'zone_outage', targetId: 'zone-a' }])
    expect(p.advance()).toBe(1)
    p.fail([])
    expect(p.advance()).toBe(1)
    p.design()
    expect(p.advance()).toBe(2)
    for (const id of ['app', 'db']) p.edit({ op: 'updateComponent', id, patch: { config: { replicas: 2 } } }, { op: 'placeComponent', id, groupIds: ['zone-a', 'zone-b'] })
    expect(p.advance()).toBe(4)
    p.simulate()
    p.fail([{ kind: 'zone_outage', targetId: 'zone-a' }])
    expect(p.advance()).toBe(5)
    expect(p.state().result!.components.every((c) => c.status !== 'overloaded')).toBe(true)
  })
})
