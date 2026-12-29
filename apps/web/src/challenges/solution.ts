/** Sample solution: the template of the same system, adjusted to the challenge's rules and targets. */
import type { AalDocument } from '@artimus/aal-spec'
import { applyChallengeRules } from '@artimus/simulation-engine'
import { TEMPLATES } from '../app/templates'
import { parseAalText } from '../persistence/io'
import type { ChallengeInfo } from './challenges'

export function sampleSolution(challenge: ChallengeInfo): AalDocument {
  const template = TEMPLATES.find((t) => t.id === challenge.id)
  const parsed = parseAalText(JSON.stringify(template?.raw ?? null))
  if (!parsed.ok) throw new Error(`No usable template for challenge "${challenge.id}".`)
  const { components = {}, connections = {} } = challenge.solution
  const doc = applyChallengeRules(parsed.aal)
  return {
    ...doc,
    system: { ...doc.system, name: `${challenge.title} (sample solution)` },
    components: doc.components.map((c) => ({ ...c, config: { ...c.config, ...components[c.id] } })),
    connections: doc.connections.map((c) => ({ ...c, config: { ...c.config, ...connections[`${c.from}>${c.to}`] } })),
    metadata: { ...doc.metadata, challenge: challenge.id },
  }
}
