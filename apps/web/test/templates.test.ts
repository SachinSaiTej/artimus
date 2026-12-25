import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { validateAalDocument } from '@artimus/aal-spec'
import { computeAvailability, simulateScenario } from '@artimus/simulation-engine'
import { parseAalText } from '@/persistence/io'
import { TEMPLATES } from '@/app/templates'

const EXAMPLES_DIR = path.resolve(import.meta.dirname, '../../../examples/templates')
const BUNDLED_DIR = path.resolve(import.meta.dirname, '../src/assets/templates')

describe('starter templates', () => {
  it('ships the six PRD systems with unique ids', () => {
    expect(TEMPLATES.map((t) => t.id).sort()).toEqual([
      'ecommerce-platform',
      'order-management',
      'ride-hailing',
      'social-feed',
      'url-shortener',
      'video-streaming',
    ])
  })

  it('keeps examples/templates identical to the bundled copies', () => {
    const aalFiles = (dir: string) => readdirSync(dir).filter((f) => f.endsWith('.aal.json')).sort()
    const bundled = aalFiles(BUNDLED_DIR)
    expect(aalFiles(EXAMPLES_DIR)).toEqual(bundled)
    for (const file of bundled) {
      expect(readFileSync(path.join(EXAMPLES_DIR, file), 'utf8'), file).toBe(
        readFileSync(path.join(BUNDLED_DIR, file), 'utf8'),
      )
    }
  })

  for (const template of TEMPLATES) {
    describe(template.title, () => {
      const parsed = parseAalText(JSON.stringify(template.raw))
      if (!parsed.ok) throw new Error(`${template.id} failed to parse`)
      const doc = parsed.aal

      it('has display info and something to learn', () => {
        expect(template.description).toBeTruthy()
        expect(template.tags.length).toBeGreaterThan(0)
        expect(template.learn.length).toBeGreaterThan(0)
      })

      it('validates with no errors or warnings', () => {
        expect(validateAalDocument(doc)).toEqual([])
      })

      it('ships a scenario the system handles without saturating', () => {
        const scenario = doc.scenarios[0]
        expect(scenario?.workload).toBeDefined()
        const result = simulateScenario(doc, scenario!)
        expect(result.summary.saturated).toBe(false)
        expect(result.summary.throughputRps).toBeCloseTo(scenario!.workload!.arrivalRatePerSec)
        expect(result.summary.endToEndLatencyMs).not.toBeNull()
      })

      it('has a computable availability report', () => {
        const report = computeAvailability(doc, doc.scenarios[0]!.workload!.entryComponentId)
        expect(report?.systemAvailability).toBeGreaterThan(0.99)
      })
    })
  }
})
