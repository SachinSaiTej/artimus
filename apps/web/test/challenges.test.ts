import { describe, expect, it } from 'vitest'
import { challengeRuns, gradeChallenge, simulateStochastic, type Challenge } from '@artimus/simulation-engine'
import { COMPONENT_CATALOGUE, createComponent, validateAalDocument, type AalDocument } from '@artimus/aal-spec'
import { TEMPLATES } from '@/app/templates'
import { CHALLENGES, challengeOf, challengeStart } from '@/challenges/challenges'
import { sampleSolution } from '@/challenges/solution'
import { parseAalText } from '@/persistence/io'

const grade = (doc: AalDocument, challenge: Challenge) =>
  gradeChallenge(doc, challenge, challengeRuns(doc, challenge).map((r) => simulateStochastic(r.doc, r.workload, r.options)))

/** The first thing most people draw: Client → Service → Database, as they come from the palette. */
function naiveDesign(start: AalDocument): AalDocument {
  const at = { x: 0, y: 0 }
  const link = (from: string, to: string) => ({ id: `${from}-${to}`, from, to, type: 'synchronous' as const, config: {}, metadata: {} })
  return {
    ...start,
    components: [...start.components, createComponent('service', at, 'api', []), createComponent('relational_database', at, 'db', [])],
    connections: [link('client', 'api'), link('api', 'db')],
  }
}

describe('challenges', () => {
  it('has one per template', () => {
    expect(CHALLENGES.map((c) => c.id).sort()).toEqual(TEMPLATES.map((t) => t.id).sort())
  })

  for (const challenge of CHALLENGES) {
    describe(challenge.title, () => {
      it('starts as a valid document with only a Client, which survives export and import', () => {
        const start = challengeStart(challenge)
        const parsed = parseAalText(JSON.stringify(start))
        expect(parsed.ok && challengeOf(parsed.aal)?.id).toBe(challenge.id)
        expect(start.components.map((c) => c.type)).toEqual(['client'])
      })

      it('uses component types that exist', () => {
        const known = COMPONENT_CATALOGUE.map((d) => d.type)
        for (const r of challenge.requirements) expect(known).toEqual(expect.arrayContaining(r.types))
      })

      it('is passed by its sample solution', () => {
        const solution = sampleSolution(challenge)
        expect(validateAalDocument(solution)).toEqual([])
        expect(grade(solution, challenge).checks.filter((c) => !c.passed)).toEqual([])
      }, 30_000)

      it('is not passed by a naive design, or by an empty one', () => {
        const naive = grade(naiveDesign(challengeStart(challenge)), challenge)
        expect(naive.passed).toBe(false)
        expect(naive.checks.filter((c) => !c.passed).every((c) => c.reason)).toBe(true)
        expect(grade(challengeStart(challenge), challenge).passed).toBe(false)
      }, 30_000)
    })
  }
})
