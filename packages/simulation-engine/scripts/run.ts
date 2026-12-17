/**
 * Dev CLI: run the analytical simulation on an AAL JSON file.
 *   npm run simulate --workspace packages/simulation-engine -- <file.aal.json> [entryId] [rateRps]
 * With no entry/rate, the document's first scenario workload is used.
 */
import { readFileSync } from 'node:fs'
import { parseAalDocument } from '@artimus/aal-spec'
import { simulateScenario, simulateWorkload, type SimulationResult } from '../src/index'

const file = process.argv[2]
if (!file) {
  console.error('usage: npm run simulate -- <path-to-aal.json> [entryId] [rateRps]')
  process.exit(1)
}

const parsed = parseAalDocument(JSON.parse(readFileSync(file, 'utf8')))
if (!parsed.ok) {
  console.error('Invalid AAL document:')
  for (const e of parsed.errors) console.error(`  [${e.code}] ${e.message}`)
  process.exit(1)
}
const doc = parsed.document

const entryArg = process.argv[3]
const rateArg = process.argv[4]
let result: SimulationResult
if (entryArg && rateArg) {
  result = simulateWorkload(doc, { entryComponentId: entryArg, arrivalRatePerSec: Number(rateArg) })
} else if (doc.scenarios[0]) {
  result = simulateScenario(doc, doc.scenarios[0])
} else {
  console.error('No scenario in the document; pass an entry id and rate explicitly.')
  process.exit(1)
}

const fmt = (n: number | null, unit = '') => (n === null ? '∞' : `${Math.round(n * 100) / 100}${unit}`)

console.log(`\nSystem: ${doc.system.name}   scenario: ${result.scenarioId}   seed: ${result.seed}`)
console.log('─'.repeat(72))
console.log(
  `Entry ${result.summary.entryComponentId} @ ${result.summary.entryRateRps} rps  →  ` +
    `throughput ${fmt(result.summary.throughputRps, ' rps')}  ` +
    `end-to-end ${fmt(result.summary.endToEndLatencyMs, ' ms')}  ` +
    `${result.summary.saturated ? 'SATURATED' : 'healthy'}`,
)
if (result.summary.bottleneckIds.length) {
  console.log(`Bottlenecks: ${result.summary.bottleneckIds.join(', ')}`)
}
console.log('─'.repeat(72))
console.table(
  result.components.map((c) => ({
    component: c.name,
    type: c.type,
    'λ rps': Math.round(c.arrivalRateRps * 100) / 100,
    'μ rps': c.serviceRateRps ?? '—',
    'ρ': c.utilization === null ? '—' : Math.round(c.utilization * 100) / 100,
    'Rc ms': fmt(c.responseTimeMs),
    status: c.status,
  })),
)
if (result.warnings.length) {
  console.log('\nWarnings:')
  for (const w of result.warnings) console.log(`  [${w.code}] ${w.message}`)
}
