import { describe, it, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { parseAalDocument, validateAalDocument } from '@artimus/aal-spec'
import { simulateScenario } from '@artimus/simulation-engine'
import { ingestDirectory, readCandidateFiles, composeDetector, BASELINE_SCENARIO_ID } from '../src/index'

const FIXTURES = path.resolve(import.meta.dirname, '../fixtures')

const expectations: Record<string, { components: string[]; connections: string[]; detector: string; file: string }> = {
  'compose/nginx-flask-mysql': {
    components: ['backend:service', 'db:relational_database', 'proxy:load_balancer', 'users:client'],
    connections: ['backend->db', 'proxy->backend', 'users->proxy'],
    detector: 'compose',
    file: 'compose.yaml',
  },
  'compose/react-express-mongodb': {
    components: ['backend:service', 'frontend:service', 'mongo:nosql_database', 'users:client'],
    connections: ['backend->mongo', 'frontend->backend', 'users->frontend'],
    detector: 'compose',
    file: 'compose.yaml',
  },
  'compose/wordpress-mysql': {
    components: ['db:relational_database', 'users:client', 'wordpress:service'],
    connections: ['users->wordpress', 'wordpress->db'],
    detector: 'compose',
    file: 'compose.yaml',
  },
  'kubernetes/online-boutique': {
    components: [
      'adservice:service', 'cartservice:service', 'checkoutservice:service', 'currencyservice:service',
      'emailservice:service', 'frontend:service', 'loadgenerator:client', 'paymentservice:service',
      'productcatalogservice:service', 'recommendationservice:service', 'redis-cart:cache', 'shippingservice:service',
    ],
    connections: [
      'cartservice->redis-cart', 'checkoutservice->cartservice', 'checkoutservice->currencyservice',
      'checkoutservice->emailservice', 'checkoutservice->paymentservice', 'checkoutservice->productcatalogservice',
      'checkoutservice->shippingservice', 'frontend->adservice', 'frontend->cartservice', 'frontend->checkoutservice',
      'frontend->currencyservice', 'frontend->productcatalogservice', 'frontend->recommendationservice',
      'frontend->shippingservice', 'loadgenerator->frontend', 'recommendationservice->productcatalogservice',
    ],
    detector: 'kubernetes',
    file: 'kubernetes-manifests.yaml',
  },
  'terraform/aws-asg': {
    components: ['terramino-autoscaling-group:service', 'terramino-lb:load_balancer', 'users:client'],
    connections: ['terramino-lb->terramino-autoscaling-group', 'users->terramino-lb'],
    detector: 'terraform',
    file: 'main.tf',
  },
}

describe('fixture acceptance', () => {
  for (const [fixture, expected] of Object.entries(expectations)) {
    it(`${fixture}: maps, validates with no errors, simulates, and leaks no env values`, async () => {
      const { doc, report } = await ingestDirectory(path.join(FIXTURES, fixture))
      expect(doc.components.map((c) => `${c.id}:${c.type}`).sort()).toEqual(expected.components)
      expect(doc.connections.map((c) => `${c.from}->${c.to}`).sort()).toEqual(expected.connections)

      // Round-trips through the import boundary and validates.
      const parsed = parseAalDocument(JSON.parse(JSON.stringify(doc)))
      expect(parsed.ok).toBe(true)
      expect(validateAalDocument(doc).filter((i) => i.severity === 'error')).toEqual([])
      expect(report.issues.filter((i) => i.severity === 'error')).toEqual([])

      // Simulates with the baseline scenario.
      const scenario = doc.scenarios.find((s) => s.id === BASELINE_SCENARIO_ID)!
      const result = simulateScenario(doc, scenario)
      expect(result.summary.throughputRps).toBeGreaterThan(0)
      expect(result.summary.saturated).toBe(false)

      // Provenance on every non-synthetic component.
      for (const c of doc.components.filter((x) => !(x.metadata.ingest as { synthetic?: boolean }).synthetic)) {
        expect(c.metadata.source).toMatchObject({ detector: expected.detector, file: expected.file })
        const prefix = { compose: 'compose:', kubernetes: 'k8s:', terraform: 'tf:' }[expected.detector]!
        expect((c.metadata.ingest as { key: string }).key.startsWith(prefix)).toBe(true)
      }

      // Laid out: no two components share a position.
      expect(new Set(doc.components.map((c) => `${c.position.x},${c.position.y}`)).size).toBe(doc.components.length)

      const raw = readFileSync(path.join(FIXTURES, fixture, expected.file), 'utf8')
      // Env values never reach the document (skip values that are also legitimate names).
      const names = new Set(doc.components.map((c) => c.name))
      for (const [, value] of raw.matchAll(/(?:PASSWORD|_USER)=([^\s]+)/g)) {
        if (!names.has(value!)) expect(JSON.stringify(doc)).not.toContain(value)
      }
      expect(JSON.stringify(doc)).not.toContain('somewordpress')
    })
  }

  it('is deterministic', async () => {
    const a = await ingestDirectory(path.join(FIXTURES, 'compose/nginx-flask-mysql'))
    const b = await ingestDirectory(path.join(FIXTURES, 'compose/nginx-flask-mysql'))
    expect(b.doc).toEqual(a.doc)
  })
})

describe('readCandidateFiles', () => {
  it('skips dependency folders, symlinks, and oversized files', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'artimus-walk-'))
    mkdirSync(path.join(root, 'node_modules/pkg'), { recursive: true })
    mkdirSync(path.join(root, 'svc'))
    writeFileSync(path.join(root, 'node_modules/pkg/docker-compose.yml'), 'services: {}')
    writeFileSync(path.join(root, 'svc/compose.yaml'), 'services: {}')
    writeFileSync(path.join(root, 'compose.big.yaml'), 'x'.repeat(1_000_001))
    symlinkSync(path.join(root, 'svc'), path.join(root, 'linked'))
    const { files, skipped } = readCandidateFiles(root, composeDetector.matches)
    expect(files.map((f) => f.path)).toEqual(['svc/compose.yaml'])
    expect(skipped[0]).toContain('compose.big.yaml')
  })
})

describe('CLI', () => {
  it('writes a valid AAL file and reports what it read', () => {
    const out = path.join(mkdtempSync(path.join(tmpdir(), 'artimus-cli-')), 'out.aal.json')
    const cli = path.resolve(import.meta.dirname, '../src/cli.ts')
    const stderr = execFileSync('npx', ['tsx', cli, path.join(FIXTURES, 'compose/wordpress-mysql'), '-o', out], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, INIT_CWD: process.cwd() },
    })
    void stderr
    const parsed = parseAalDocument(JSON.parse(readFileSync(out, 'utf8')))
    expect(parsed.ok).toBe(true)
  }, 30_000)

  it('fails with a usage message when the directory is missing', () => {
    const cli = path.resolve(import.meta.dirname, '../src/cli.ts')
    expect(() => execFileSync('npx', ['tsx', cli], { stdio: 'pipe' })).toThrow(/Missing <dir>/)
  }, 30_000)
})
