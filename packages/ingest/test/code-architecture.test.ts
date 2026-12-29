import { describe, it, expect } from 'vitest'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { applyCommand, readFlows, validateAalDocument, type AalDocument } from '@artimus/aal-spec'
import { simulateScenario } from '@artimus/simulation-engine'
import { ingestDirectory } from '../src/index'
import { matchPath, publicPath } from '../src/code/architecture'

const SHOP = path.resolve(import.meta.dirname, '../fixtures/code/shop')

function repo(files: Record<string, string>): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'artimus-code-'))
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(dir, file)), { recursive: true })
    writeFileSync(path.join(dir, file), text)
  }
  return dir
}

const names = (doc: AalDocument) => new Map(doc.components.map((c) => [c.id, c.name]))
const components = (doc: AalDocument) => doc.components.map((c) => `${c.name}:${c.type}`).sort()
const connections = (doc: AalDocument) => doc.connections.map((k) => `${names(doc).get(k.from)}${k.type === 'asynchronous' ? '~>' : '->'}${names(doc).get(k.to)}`).sort()
const path_ = (doc: AalDocument, name: string) => {
  const flow = readFlows(doc).find((f) => f.name === name)
  if (!flow) throw new Error(`no flow ${name}; have ${readFlows(doc).map((f) => f.name).join(' | ')}`)
  return { steps: flow.steps.map((s) => `${names(doc).get(s.from)}->${names(doc).get(s.to)} ${s.label}`), gaps: flow.gaps, entry: names(doc).get(flow.entry) }
}

describe('a system written in Python and Java', () => {
  it('shows services, databases, the broker, and outside systems', async () => {
    const { doc, report } = await ingestDirectory(SHOP)
    expect(components(doc)).toEqual([
      'Mail server:service', 'Users:client', 'kafka:event_stream', 'notifications:worker', 'orders-db:relational_database',
      'orders:service', 'payments MySQL:relational_database', 'payments:service',
    ])
    expect(connections(doc)).toEqual([
      'Users->orders', 'kafka~>notifications', 'notifications->Mail server', 'orders->orders-db', 'orders->payments', 'orders~>kafka', 'payments->payments MySQL',
    ])
    expect(validateAalDocument(doc).filter((i) => i.severity === 'error')).toEqual([])
    expect(report.issues).toEqual([])
    expect(simulateScenario(doc, doc.scenarios[0]!).summary.throughputRps).toBeGreaterThan(0)
  })

  it('follows one API through every service, database, and queue', async () => {
    const { doc } = await ingestDirectory(SHOP)
    expect(path_(doc, 'POST /api/orders')).toEqual({
      entry: 'orders',
      gaps: [],
      steps: [
        'orders->payments POST /payments',
        'payments->payments MySQL findById',
        'payments->payments MySQL save',
        'orders->orders-db add',
        'orders->kafka publish order-placed',
        'kafka->notifications consume order-placed',
        'notifications->Mail server send',
      ],
    })
    expect(path_(doc, 'GET /api/orders/{order_id}').steps).toEqual(['orders->orders-db execute'])
    expect(path_(doc, 'GET /api/orders/health/live').steps).toEqual([])
  })

  it('points every step at the line it came from and leaks no secrets', async () => {
    const { doc } = await ingestDirectory(SHOP)
    const step = readFlows(doc).find((f) => f.name === 'POST /api/orders')!.steps[0]!
    expect(step).toMatchObject({ file: 'orders/app/clients.py', line: 9 })
    expect(JSON.stringify(doc)).not.toContain('not-a-real-secret')
  })
})

describe('naming what the code talks to', () => {
  const app = (body: string, more: Record<string, string> = {}) => repo({ 'requirements.txt': 'fastapi\n', 'main.py': `from fastapi import FastAPI\nimport httpx\nimport os\napp = FastAPI()\n${body}`, ...more })

  it('shows a public host as outside, and says when an address is only known at run time', async () => {
    const { doc } = await ingestDirectory(app(`
@app.get("/weather")
def weather():
    return httpx.get("https://api.weather.dev/v1/today").json()

@app.get("/proxy")
def proxy(target: str):
    return httpx.get(target).json()
`))
    expect(components(doc)).toContain('api.weather.dev:service')
    expect(doc.components.find((c) => c.name === 'api.weather.dev')!.metadata.outside).toBe(true)
    expect(path_(doc, 'GET /proxy').gaps[0]).toMatch(/main\.py:\d+: the address is decided at run time/)
  })

  it('resolves neighbours on localhost by port', async () => {
    const flask = (port: number, body: string) => `from flask import Flask\nimport requests\napp = Flask(__name__)\n${body}\nif __name__ == "__main__":\n    app.run(port=${port})\n`
    const { doc } = await ingestDirectory(repo({
      'services/users.py': flask(5000, '@app.route("/users/<name>")\ndef user(name):\n    return requests.get("http://127.0.0.1:5001/bookings/{}".format(name)).json()\n'),
      'services/bookings.py': flask(5001, '@app.route("/bookings/<name>")\ndef booking(name):\n    return {}\n'),
    }))
    expect(connections(doc)).toContain('users->bookings')
  })

  it('does not take a bean validator for a database', async () => {
    const { doc } = await ingestDirectory(repo({
      'pom.xml': '<project><artifactId>api</artifactId></project>',
      'src/main/java/a/Api.java': 'package a;\nimport org.hibernate.validator.constraints.Length;\nimport org.springframework.web.bind.annotation.*;\n@RestController\npublic class Api {\n  @GetMapping("/x")\n  public String x() { return ""; }\n}\n',
    }))
    expect(doc.components.filter((c) => c.type === 'relational_database')).toEqual([])
  })

  it('runs Celery tasks in a worker behind the queue', async () => {
    const { doc } = await ingestDirectory(app(`
from tasks import resize

@app.post("/images")
def upload():
    resize.delay(1)
`, { 'tasks.py': 'from celery import Celery\nimport redis\ncelery = Celery("tasks", broker="redis://cache:6379/0")\nstore = redis.Redis()\n\n@celery.task\ndef resize(image):\n    store.set("k", image)\n' }))
    expect(doc.components.some((c) => c.type === 'worker')).toBe(true)
    const { steps } = path_(doc, 'POST /images')
    expect(steps).toHaveLength(3)
    expect(steps[2]).toMatch(/worker->.* set$/)
  })

  it('implements a gRPC service through a base class', async () => {
    const { doc } = await ingestDirectory(repo({
      'email/requirements.txt': 'grpcio\n',
      'email/server.py': 'import grpc\nimport demo_pb2_grpc\n\nclass Base(demo_pb2_grpc.EmailServiceServicer):\n  pass\n\nclass Email(Base):\n  def Send(self, request, context):\n    return None\n\nif __name__ == "__main__":\n  grpc.server(None).start()\n',
    }))
    expect(readFlows(doc).map((f) => f.name)).toEqual(['EmailService/Send'])
  })
})

describe('gateways', () => {
  it('shows the public path and starts at the gateway', async () => {
    const java = (name: string, extra: string) => `package a;\nimport org.springframework.boot.autoconfigure.SpringBootApplication;\nimport org.springframework.web.bind.annotation.*;\n@SpringBootApplication\n@RestController\npublic class ${name} {\n${extra}\n}\n`
    const pom = (name: string) => `<project><artifactId>${name}</artifactId></project>`
    const { doc } = await ingestDirectory(repo({
      'gateway/pom.xml': pom('gateway'),
      'gateway/src/main/java/a/Gateway.java': java('Gateway', ''),
      'gateway/src/main/resources/application.yml': 'spring:\n  cloud:\n    gateway:\n      routes:\n        - id: vets\n          uri: lb://vets\n          predicates:\n            - Path=/api/vet/**\n          filters:\n            - StripPrefix=2\n',
      'vets/pom.xml': pom('vets'),
      'vets/src/main/java/a/Vets.java': java('Vets', '  @GetMapping("/vets")\n  public String all() { return ""; }'),
    }))
    expect(path_(doc, 'GET /api/vet/vets')).toEqual({ entry: 'gateway', gaps: [], steps: ['gateway->vets GET /vets'] })
    expect(doc.components.find((c) => c.name === 'gateway')!.type).toBe('api_gateway')
    expect(connections(doc)).toContain('Users->gateway')
    expect(connections(doc)).not.toContain('Users->vets')
  })

  it('tells a path without a leading slash from a media type', async () => {
    const { doc } = await ingestDirectory(repo({
      'pom.xml': '<project><artifactId>visits</artifactId></project>',
      'src/main/java/a/Visits.java': 'package a;\nimport org.springframework.web.bind.annotation.*;\n@RestController\npublic class Visits {\n  @GetMapping("pets/visits")\n  public String a() { return ""; }\n  @GetMapping(produces = "text/html", value = "page")\n  public String b() { return ""; }\n}\n',
    }))
    expect(readFlows(doc).map((f) => f.name).sort()).toEqual(['GET /page', 'GET /pets/visits'])
  })

  it('maps gateway patterns and called paths', () => {
    expect(publicPath('/api/vet/**', 2, '/vets')).toBe('/api/vet/vets')
    expect(publicPath('/accounts/**', 0, '/accounts/{name}')).toBe('/accounts/{name}')
    expect(publicPath('/accounts/**', 0, '/statistics')).toBeUndefined()
    expect(matchPath('/users/{}', '/users/<name>')).toBeGreaterThanOrEqual(100)
    expect(matchPath('/users/me', '/users/me')).toBeGreaterThan(matchPath('/users/me', '/users/{id}'))
    expect(matchPath('/users/{}', '/orders/{id}')).toBe(0)
    expect(matchPath('/{}', '/orders/items/{id}')).toBe(0)
  })
})

describe('the same system described more than once', () => {
  const k8s = (name: string) => `apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: ${name}\nspec:\n  template:\n    spec:\n      containers:\n        - name: ${name}\n          image: ${name === 'db' ? 'postgres:16' : `acme/${name}`}\n---\n`

  it('combines copies of a deployment', async () => {
    const { doc } = await ingestDirectory(repo({ 'base/all.yaml': k8s('shop') + k8s('cart'), 'release/all.yaml': k8s('shop') + k8s('cart') }))
    expect(components(doc).filter((c) => !c.startsWith('Users'))).toEqual(['cart:service', 'shop:service'])
  })

  it('keeps two services\' own databases apart even when both are called db', async () => {
    const { doc } = await ingestDirectory(repo({ 'orders/k8s.yaml': k8s('orders') + k8s('db'), 'payments/k8s.yaml': k8s('payments') + k8s('db') }))
    expect(doc.components.filter((c) => c.type === 'relational_database')).toHaveLength(2)
  })

  it('does not read an image owner as a queue', async () => {
    const { doc } = await ingestDirectory(repo({ 'compose.yaml': 'services:\n  accounts:\n    image: sqshq/accounts\n' }))
    expect(components(doc)).toContain('accounts:service')
  })
})

describe('reading the same repository again', () => {
  it('changes nothing when the code did not change', async () => {
    const first = await ingestDirectory(SHOP)
    const second = await ingestDirectory(SHOP, { previous: first.doc })
    expect(second.doc).toEqual(first.doc)
  })

  it('keeps your names and positions while API paths follow the code', async () => {
    const first = await ingestDirectory(SHOP)
    const edited = applyCommand(first.doc, { op: 'updateComponent', id: 'payments', patch: { name: 'Billing' } })
    if (!edited.ok) throw new Error('edit failed')
    const stale = { ...edited.doc, metadata: { ...edited.doc.metadata, flows: [] } }
    const { doc } = await ingestDirectory(SHOP, { previous: stale })
    expect(path_(doc, 'POST /api/orders').steps[0]).toBe('orders->Billing POST /payments')
  })
})

describe('what the code mentions but does not use', () => {
  const search = {
    'requirements.txt': 'fastapi\nrequests\n',
    'main.py': 'import os\nfrom fastapi import FastAPI\nfrom scraper import Scraper\nfrom searcher import AcmeSearcher\napp = FastAPI()\nscraper = Scraper()\nsearcher = AcmeSearcher()\n@app.post("/scrape")\ndef scrape(url: str):\n    searcher.search(url)\n    return scraper.fetch(url)\n',
    'scraper.py': 'import requests\nUSER_AGENT = "Mozilla/5.0 (compatible; Bot/1.0; +https://my-bot.com/about)"\nclass Scraper:\n    def __init__(self):\n        self.session = requests.Session()\n        self.session.headers.update({"User-Agent": USER_AGENT})\n    def fetch(self, url):\n        return self.session.get(url, timeout=10)\n',
    'searcher.py': 'import os\nfrom acmesearch import Client\nclass AcmeSearcher:\n    def __init__(self):\n        self.client = Client(os.getenv("ACMESEARCH_API_KEY"))\n    def search(self, q):\n        return self.client.search(q)\n',
    'old.py': 'import requests\nclass OldSearcher:\n    def search(self, q):\n        return requests.get("https://old-search.com/v1", params={"q": q})\n',
  }

  it('does not draw the address in a User-Agent, and says the real one is decided at run time', async () => {
    const { doc } = await ingestDirectory(repo(search))
    expect(JSON.stringify(doc)).not.toContain('my-bot.com')
    expect(path_(doc, 'POST /scrape')).toMatchObject({ steps: [], gaps: [expect.stringMatching(/scraper\.py:8: the address is decided at run time/)] })
  })

  it('names an unknown library, with the credential that gives it away', async () => {
    const { report } = await ingestDirectory(repo({ ...search, 'util.py': 'import oddlib\nimport json\nimport scraper\n' }))
    expect(report.unrecognised).toEqual([
      { name: 'acmesearch', file: 'searcher.py', line: 2, credential: 'ACMESEARCH_API_KEY' },
      { name: 'oddlib', file: 'util.py', line: 1 },
    ])
  })

  it('marks a connection no API leads to, and unmarks it once one does', async () => {
    const first = await ingestDirectory(repo(search))
    expect(first.report.unreached.map((u) => u.to)).toEqual(['old-search.com'])
    const wired = { ...search, 'main.py': search['main.py'].replace('import AcmeSearcher\n', 'import AcmeSearcher\nfrom old import OldSearcher\n').replace('AcmeSearcher()\n', 'OldSearcher()\n') }
    const second = await ingestDirectory(repo(wired), { previous: first.doc })
    expect(second.report.unreached).toEqual([])
  })

  it('does not mark calls made at start-up or from a framework hook', async () => {
    const { report } = await ingestDirectory(repo({
      ...search,
      'old.py': 'import requests\nfrom main import app\n@app.on_event("startup")\ndef warm():\n    requests.get("https://old-search.com/v1")\ndef load():\n    requests.get("https://feed.acme.com/x")\nif __name__ == "__main__":\n    load()\n',
    }))
    expect(report.unreached).toEqual([])
  })
})
