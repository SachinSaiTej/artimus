/** Runs every possible fix in the simulator, a few at a time, and keeps the ones that helped. */
import type { AalDocument, AalWorkload } from '@artimus/aal-spec'
import { outcomeOf, possibleFixes, rankFixes, simulateWorkload, withFix, type FixOutcome, type SimulationResult, type StochasticOptions, type StochasticResult, type TriedFix } from '@artimus/simulation-engine'
import { runStochastic, type StochasticRun } from './stochastic-runner'

export interface FixSearch {
  before: FixOutcome
  best: TriedFix[]
  /** How many were tried. */
  tried: number
}

export interface FixSearchRun {
  promise: Promise<FixSearch>
  cancel: () => void
}

const PARALLEL_RUNS = 3

/** `result` is the run to improve on; every fix is measured with the same settings, seed, and failures. */
export function findFixes(doc: AalDocument, workload: AalWorkload, result: SimulationResult, options: StochasticOptions): FixSearchRun {
  const stochastic = 'timeSeries' in result
  const candidates = possibleFixes(doc, workload, result, options.faults).flatMap((fix) => {
    const fixed = withFix(doc, fix)
    return fixed ? [{ fix, doc: fixed }] : []
  })
  const before = outcomeOf(doc, workload, result)
  const running = new Set<StochasticRun>()
  let cancelled = false

  const measure = async (fixed: AalDocument): Promise<SimulationResult> => {
    if (!stochastic) return simulateWorkload(fixed, workload, { faults: options.faults })
    const run = runStochastic({ doc: fixed, workload, options: { ...options, durationSeconds: (result as StochasticResult).simulatedSeconds } })
    running.add(run)
    try {
      return await run.promise
    } finally {
      running.delete(run)
    }
  }

  const search = async (): Promise<FixSearch> => {
    const waiting = [...candidates]
    const tried: TriedFix[] = []
    const work = async () => {
      for (let next = waiting.shift(); next; next = waiting.shift()) {
        if (cancelled) throw new Error('cancelled')
        const measured = await measure(next.doc)
        tried.push({ ...next, outcome: outcomeOf(next.doc, workload, measured) })
      }
    }
    await Promise.all(Array.from({ length: PARALLEL_RUNS }, work))
    // Finishing order differs between runs; the answer must not.
    const order = new Map(candidates.map((c, i) => [c.fix.id, i]))
    tried.sort((a, b) => order.get(a.fix.id)! - order.get(b.fix.id)!)
    return { before, best: rankFixes(before, tried), tried: tried.length }
  }
  return {
    promise: search(),
    cancel: () => {
      cancelled = true
      for (const run of running) run.cancel()
    },
  }
}
