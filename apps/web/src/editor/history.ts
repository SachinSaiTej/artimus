/**
 * Pure undo/redo history over immutable snapshots. Kept free of React and the
 * document type so it is trivially testable: `record` on each edit (storing the
 * state *before* the edit), then `undo`/`redo` swap the live state against the
 * stacks. A bounded `past` prevents unbounded memory growth on long sessions.
 */
export interface History<T> {
  past: T[]
  future: T[]
}

export const HISTORY_LIMIT = 100

export function emptyHistory<T>(): History<T> {
  return { past: [], future: [] }
}

export function canUndo<T>(h: History<T>): boolean {
  return h.past.length > 0
}

export function canRedo<T>(h: History<T>): boolean {
  return h.future.length > 0
}

/** Record the pre-edit state. Clears the redo stack (a new edit forks history). */
export function record<T>(h: History<T>, before: T, limit = HISTORY_LIMIT): History<T> {
  const past = [...h.past, before]
  if (past.length > limit) past.shift()
  return { past, future: [] }
}

/** Undo: returns the restored (previous) state and the new history, or null if empty. */
export function undo<T>(h: History<T>, current: T): { history: History<T>; restored: T } | null {
  if (h.past.length === 0) return null
  const restored = h.past[h.past.length - 1]!
  return {
    history: { past: h.past.slice(0, -1), future: [...h.future, current] },
    restored,
  }
}

/** Redo: returns the re-applied state and the new history, or null if empty. */
export function redo<T>(h: History<T>, current: T): { history: History<T>; restored: T } | null {
  if (h.future.length === 0) return null
  const restored = h.future[h.future.length - 1]!
  return {
    history: { past: [...h.past, current], future: h.future.slice(0, -1) },
    restored,
  }
}
