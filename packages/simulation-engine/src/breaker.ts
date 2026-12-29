/**
 * Circuit breaker for one connection. Closed: calls pass and are counted over a
 * sliding window. Open: calls are rejected at once. After `openSeconds` a single
 * trial call decides whether it closes again.
 */
import type { BreakerSettings } from './graph'

const SLOTS = 10

export type Permission = 'pass' | 'trial' | 'reject'

export class CircuitBreaker {
  /** Times it was not closed, for charts: `end` is missing while still open. */
  readonly openings: { startMs: number; endMs?: number }[] = []
  private state: 'closed' | 'open' | 'half-open' = 'closed'
  private reopenAt = 0
  private readonly slots = Array.from({ length: SLOTS }, () => ({ slot: -1, ok: 0, failed: 0 }))
  private readonly settings: BreakerSettings

  constructor(settings: BreakerSettings) {
    this.settings = settings
  }

  ask(nowMs: number): Permission {
    if (this.state === 'closed') return 'pass'
    if (this.state === 'open' && nowMs >= this.reopenAt) {
      this.state = 'half-open'
      return 'trial'
    }
    return 'reject'
  }

  report(nowMs: number, ok: boolean, trial: boolean): void {
    if (trial) {
      if (ok) {
        this.state = 'closed'
        this.openings[this.openings.length - 1]!.endMs = nowMs
        for (const s of this.slots) s.slot = -1
      } else this.open(nowMs)
      return
    }
    // Answers to calls made before it opened say nothing new.
    if (this.state !== 'closed') return
    const width = (this.settings.windowSeconds * 1000) / SLOTS
    const slot = Math.floor(nowMs / width)
    const entry = this.slots[slot % SLOTS]!
    if (entry.slot !== slot) Object.assign(entry, { slot, ok: 0, failed: 0 })
    if (ok) entry.ok++
    else entry.failed++
    if (ok) return
    let calls = 0
    let failed = 0
    for (const s of this.slots) {
      if (s.slot <= slot - SLOTS) continue
      calls += s.ok + s.failed
      failed += s.failed
    }
    if (calls >= this.settings.minimumCalls && failed / calls >= this.settings.failureThreshold) {
      this.openings.push({ startMs: nowMs })
      this.open(nowMs)
    }
  }

  private open(nowMs: number): void {
    this.state = 'open'
    this.reopenAt = nowMs + this.settings.openSeconds * 1000
  }
}
