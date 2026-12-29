/**
 * Acceptance on real repositories (not part of CI: it needs their source).
 * The expected lists were written by reading the repositories, not by running
 * the ingester. Clone each repository at the pinned commit into one folder, then:
 *
 *   npm run accept -w @artimus/ingest -- <folder>
 */
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { readFlows, validateAalDocument } from '@artimus/aal-spec'
import { simulateScenario } from '@artimus/simulation-engine'
import { ingestDirectory } from '../src/index'

interface Expected {
  repo: string
  commit: string
  apis: string[]
  /** Calls visible in the code. Deployment-only links (configuration server, registry) are not listed. */
  connections: string[]
  /** Component names on the path of selected APIs, in order of first use. */
  paths: Record<string, string[]>
}

const EXPECTED: Expected[] = [
  {
    repo: 'fastapi/full-stack-fastapi-template',
    commit: '7578e890e346fad139e34ce8900fd6b72ef7ccb1',
    apis: [
      'POST /login/access-token', 'POST /login/test-token', 'POST /password-recovery/{email}', 'POST /reset-password', 'POST /password-recovery-html-content/{email}',
      'POST /utils/test-email', 'GET /utils/health-check', 'POST /private/users',
      'GET /users', 'POST /users', 'PATCH /users/me', 'PATCH /users/me/password', 'GET /users/me', 'DELETE /users/me', 'POST /users/signup',
      'GET /users/{user_id}', 'PATCH /users/{user_id}', 'DELETE /users/{user_id}',
      'GET /items', 'GET /items/{id}', 'POST /items', 'PUT /items/{id}', 'DELETE /items/{id}',
    ].map((a) => a.replace(' /', ' /api/v1/')),
    connections: ['backend > db', 'backend > Mail server'],
    paths: {
      'GET /api/v1/items/{id}': ['backend', 'db'],
      'POST /api/v1/password-recovery/{email}': ['backend', 'db', 'Mail server'],
      'GET /api/v1/utils/health-check': ['backend'],
    },
  },
  {
    repo: 'spring-petclinic/spring-petclinic-microservices',
    commit: '0c39b29a45925503fabdffa810e25ca330b21f17',
    apis: [
      'GET /api/gateway/owners/{ownerId}', 'GET /fallback', 'POST /fallback',
      'POST /api/customer/owners', 'GET /api/customer/owners/{ownerId}', 'GET /api/customer/owners', 'PUT /api/customer/owners/{ownerId}',
      'GET /api/customer/petTypes', 'POST /api/customer/owners/{ownerId}/pets', 'PUT /api/customer/owners/*/pets/{petId}', 'GET /api/customer/owners/*/pets/{petId}',
      'POST /api/genai/chatclient', 'GET /api/vet/vets',
      'POST /api/visit/owners/*/pets/{petId}/visits', 'GET /api/visit/owners/*/pets/{petId}/visits', 'GET /api/visit/pets/visits',
    ],
    connections: [
      'api-gateway > customers-service', 'api-gateway > visits-service', 'api-gateway > vets-service', 'api-gateway > genai-service',
      'genai-service > customers-service', 'genai-service > vets-service', 'genai-service > OpenAI API',
      'customers-service > customers-service MySQL', 'visits-service > visits-service MySQL', 'vets-service > vets-service MySQL',
    ],
    paths: {
      'GET /api/gateway/owners/{ownerId}': ['api-gateway', 'customers-service', 'customers-service MySQL', 'visits-service', 'visits-service MySQL'],
      'GET /api/vet/vets': ['api-gateway', 'vets-service', 'vets-service MySQL'],
      // The model decides at run time to call back into customers and vets, so a path read from code ends here.
      'POST /api/genai/chatclient': ['api-gateway', 'genai-service', 'OpenAI API'],
    },
  },
]

function compare(label: string, expected: readonly string[], found: readonly string[]): boolean {
  const missing = expected.filter((e) => !found.includes(e))
  const extra = found.filter((f) => !expected.includes(f))
  console.info(`  ${label}: ${expected.length - missing.length} of ${expected.length} found, ${extra.length} extra`)
  for (const m of missing) console.info(`    missing  ${m}`)
  for (const e of extra) console.info(`    extra    ${e}`)
  return missing.length === 0 && extra.length === 0
}

const folder = path.resolve(process.env.INIT_CWD ?? process.cwd(), process.argv[2] ?? '.')
let passed = true
for (const expected of EXPECTED) {
  const root = path.join(folder, expected.repo.split('/')[1]!)
  console.info(`\n${expected.repo} @ ${expected.commit.slice(0, 7)}`)
  if (!existsSync(root)) {
    console.info(`  not found: git clone https://github.com/${expected.repo} ${root} && git -C ${root} checkout ${expected.commit}`)
    passed = false
    continue
  }
  const commit = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
  if (commit !== expected.commit) {
    console.info(`  at ${commit.slice(0, 7)}; the expected lists were written for ${expected.commit.slice(0, 7)}`)
    passed = false
    continue
  }
  const started = performance.now()
  const { doc } = await ingestDirectory(root)
  console.info(`  ${doc.components.length} components, ${doc.connections.length} connections in ${Math.round(performance.now() - started)} ms`)
  const name = new Map(doc.components.map((c) => [c.id, c.name]))
  const flows = readFlows(doc)
  const fromCode = doc.connections.filter((c) => c.metadata.calls).map((c) => `${name.get(c.from)} > ${name.get(c.to)}`)
  // Links that only repeat a deployment setting are not calls.
  const settingsOnly = doc.connections.filter((c) => (c.metadata.calls as { label: string }[] | undefined)?.every((k) => k.label.startsWith('setting '))).map((c) => `${name.get(c.from)} > ${name.get(c.to)}`)
  const results = [
    compare('APIs', expected.apis, flows.filter((f) => f.kind === 'http').map((f) => f.name)),
    compare('connections', expected.connections, fromCode.filter((c) => !settingsOnly.includes(c))),
    ...Object.entries(expected.paths).map(([api, components]) => {
      const flow = flows.find((f) => f.name === api)
      const visited = flow ? [...new Set([flow.entry, ...flow.steps.flatMap((s) => [s.from, s.to])])].map((id) => name.get(id)!) : []
      const same = visited.join(' > ') === components.join(' > ')
      console.info(`  path ${api}: ${same ? 'correct' : `expected ${components.join(' > ')}, found ${visited.join(' > ') || 'nothing'}`}`)
      return same
    }),
  ]
  const errors = validateAalDocument(doc).filter((i) => i.severity === 'error')
  const throughput = simulateScenario(doc, doc.scenarios[0]!).summary.throughputRps
  console.info(`  validation errors: ${errors.length}; simulates: ${throughput > 0 ? 'yes' : 'no'}`)
  passed = passed && results.every(Boolean) && errors.length === 0 && throughput > 0
}
console.info(passed ? '\nAll acceptance checks passed.' : '\nSome acceptance checks did not pass.')
process.exitCode = passed ? 0 : 1
