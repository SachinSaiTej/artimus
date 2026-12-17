import { describe, it, expect } from 'vitest'
import {
  emptyHistory,
  record,
  undo,
  redo,
  canUndo,
  canRedo,
  HISTORY_LIMIT,
} from '@/editor/history'

describe('editor history reducer', () => {
  it('starts empty', () => {
    const h = emptyHistory<string>()
    expect(canUndo(h)).toBe(false)
    expect(canRedo(h)).toBe(false)
    expect(undo(h, 'live')).toBeNull()
    expect(redo(h, 'live')).toBeNull()
  })

  it('records a pre-edit snapshot and undoes to it', () => {
    // state was 'A', an edit made it 'B' → we recorded 'A' before the edit.
    const h = record(emptyHistory<string>(), 'A')
    expect(canUndo(h)).toBe(true)
    const u = undo(h, 'B')
    expect(u).not.toBeNull()
    expect(u!.restored).toBe('A')
    expect(u!.history.future).toEqual(['B'])
    expect(canRedo(u!.history)).toBe(true)
  })

  it('redo re-applies the undone state', () => {
    const h = record(emptyHistory<string>(), 'A')
    const u = undo(h, 'B')!
    const r = redo(u.history, u.restored)
    expect(r).not.toBeNull()
    expect(r!.restored).toBe('B')
    expect(canRedo(r!.history)).toBe(false)
    expect(r!.history.past).toEqual(['A'])
  })

  it('a new record clears the redo stack (history forks)', () => {
    const h = record(emptyHistory<string>(), 'A')
    const u = undo(h, 'B')!
    expect(canRedo(u.history)).toBe(true)
    const forked = record(u.history, 'A') // new edit from 'A'
    expect(canRedo(forked)).toBe(false)
    expect(forked.future).toEqual([])
  })

  it('bounds the past stack at HISTORY_LIMIT, dropping the oldest', () => {
    let h = emptyHistory<number>()
    for (let i = 0; i < HISTORY_LIMIT + 10; i++) h = record(h, i)
    expect(h.past.length).toBe(HISTORY_LIMIT)
    expect(h.past[0]).toBe(10) // 0..9 dropped
    expect(h.past[h.past.length - 1]).toBe(HISTORY_LIMIT + 9)
  })

  it('round-trips multiple undo/redo steps', () => {
    // live progression A -> B -> C, recording the prior state each edit.
    let h = emptyHistory<string>()
    h = record(h, 'A') // before B
    h = record(h, 'B') // before C, live is 'C'
    const u1 = undo(h, 'C')!
    expect(u1.restored).toBe('B')
    const u2 = undo(u1.history, u1.restored)!
    expect(u2.restored).toBe('A')
    expect(canUndo(u2.history)).toBe(false)
    const r1 = redo(u2.history, u2.restored)!
    expect(r1.restored).toBe('B')
  })
})
