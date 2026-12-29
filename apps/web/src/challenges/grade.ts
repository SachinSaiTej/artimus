/** Runs a challenge's three simulations side by side in workers and grades the result. */
import type { AalDocument } from '@artimus/aal-spec'
import { challengeRuns, gradeChallenge, type Challenge, type ChallengeGrade } from '@artimus/simulation-engine'
import { runStochastic } from '../editor/stochastic-runner'

export interface GradeRun {
  promise: Promise<ChallengeGrade>
  cancel: () => void
}

export function runGrade(doc: AalDocument, challenge: Challenge): GradeRun {
  const runs = challengeRuns(doc, challenge).map(runStochastic)
  const cancel = () => runs.forEach((r) => r.cancel())
  const promise = Promise.all(runs.map((r) => r.promise)).then(
    (results) => gradeChallenge(doc, challenge, results),
    (error: unknown) => {
      cancel()
      throw error
    },
  )
  return { promise, cancel }
}
