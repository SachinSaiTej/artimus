/**
 * Which guides someone has finished, and whether they have seen the hint about them.
 * Kept in this browser. Once there are accounts, this belongs to the account.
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

function save(change: Partial<Learning>): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...readLearning(), ...change }))
  } catch {
    // Not remembered; nothing else depends on it.
  }
}

export const markHintSeen = (): void => save({ hintSeen: true })
export const markGuideDone = (id: string): void => save({ done: [...new Set([...readLearning().done, id])] })

/** Calls back when another tab, such as a live example, changes it. */
export function onLearningChange(listener: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY || e.key === null) listener()
  }
  window.addEventListener('storage', onStorage)
  return () => window.removeEventListener('storage', onStorage)
}
