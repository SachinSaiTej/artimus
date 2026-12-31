/**
 * Which guides someone has finished, and whether they have seen the hint about them.
 * Kept in this browser. When someone is signed in, account/AccountProvider.tsx keeps it in
 * step with the account.
 */
const KEY = 'artimus.learning'

export interface Learning {
  done: string[]
  hintSeen: boolean
}

export function readLearning(): Learning {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    const { done, hintSeen } = (typeof stored === 'object' && stored !== null ? stored : {}) as Partial<Learning>
    return { done: Array.isArray(done) ? done.filter((id) => typeof id === 'string') : [], hintSeen: hintSeen === true }
  } catch {
    // Storage is blocked: a hint that comes back on every visit would be worse than none.
    return { done: [], hintSeen: true }
  }
}

const listeners = new Set<() => void>()

function save(change: Partial<Learning>): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...readLearning(), ...change }))
    listeners.forEach((listener) => listener())
  } catch {
    // Not remembered; nothing else depends on it.
  }
}

export const markHintSeen = (): void => save({ hintSeen: true })
export const markGuideDone = (id: string): void => addLearning({ done: [id], hintSeen: false })

/** Adds what is known from elsewhere. Nothing becomes unfinished or unseen. */
export function addLearning(more: Learning): void {
  const { done, hintSeen } = readLearning()
  if ((hintSeen || !more.hintSeen) && more.done.every((id) => done.includes(id))) return
  save({ done: [...new Set([...done, ...more.done])], hintSeen: hintSeen || more.hintSeen })
}

/** Calls back when it changes, here or in another tab, such as a live example. */
export function onLearningChange(listener: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY || e.key === null) listener()
  }
  listeners.add(listener)
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', onStorage)
  }
}
