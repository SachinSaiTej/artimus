/**
 * Main-thread client for the stochastic simulator. Each run gets a fresh worker
 * that is terminated afterwards (or on cancel), so a superseded run can never
 * deliver a stale result.
 */
import type { AalDocument, AalWorkload } from '@artimus/aal-spec'
import { simulateStochastic, type StochasticOptions, type StochasticResult } from '@artimus/simulation-engine'

export interface StochasticRequest {
  doc: AalDocument
  workload: AalWorkload
  options: StochasticOptions
}

export type StochasticResponse = { ok: true; result: StochasticResult } | { ok: false; error: string }

export interface StochasticRun {
  promise: Promise<StochasticResult>
  cancel: () => void
}

export function runStochastic(request: StochasticRequest): StochasticRun {
  if (typeof Worker === 'undefined') {
    // Non-browser fallback (tests, very old browsers): run inline.
    return { promise: Promise.resolve().then(() => simulateStochastic(request.doc, request.workload, request.options)), cancel: () => {} }
  }
  const worker = new Worker(new URL('./stochastic.worker.ts', import.meta.url), { type: 'module' })
  let settled = false
  let rejectRun: (reason: Error) => void = () => {}
  const promise = new Promise<StochasticResult>((resolve, reject) => {
    rejectRun = reject
    worker.onmessage = (event: MessageEvent<StochasticResponse>) => {
      settled = true
      worker.terminate()
      if (event.data.ok) resolve(event.data.result)
      else reject(new Error(event.data.error))
    }
    worker.onerror = (event) => {
      settled = true
      worker.terminate()
      reject(new Error(event.message || 'Stochastic simulation failed.'))
    }
  })
  worker.postMessage(request)
  return {
    promise,
    cancel: () => {
      if (settled) return
      settled = true
      worker.terminate()
      rejectRun(new Error('cancelled'))
    },
  }
}
