/// <reference lib="webworker" />
/** Runs the stochastic simulator off the main thread so the editor stays responsive. */
import { simulateStochastic } from '@artimus/simulation-engine'
import type { StochasticRequest, StochasticResponse } from './stochastic-runner'

self.onmessage = (event: MessageEvent<StochasticRequest>) => {
  const { doc, workload, options } = event.data
  let response: StochasticResponse
  try {
    response = { ok: true, result: simulateStochastic(doc, workload, options) }
  } catch (err) {
    response = { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
  ;(self as unknown as Worker).postMessage(response)
}
