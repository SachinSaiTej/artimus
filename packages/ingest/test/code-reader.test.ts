import { describe, it, expect } from 'vitest'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { readCodebase } from '../src/index'
import { normalizeCallee, simpleType, urlsIn } from '../src/code/facts'
import { isProductionSource } from '../src/code/languages'
import { readSource } from '../src/code/reader'
import { readCandidateFiles } from '../src/walk'

const python = (text: string) => readSource({ path: 'app/main.py', text }, 'python')
const java = (text: string) => readSource({ path: 'src/main/java/a/A.java', text }, 'java')

describe('Python', () => {
  it('reads imports with the names they bind', async () => {
    const { imports } = await python('import redis\nimport os.path as p\nfrom app.db import session, engine as e\nfrom . import crud\n')
    expect(imports).toEqual([
      { module: 'redis', names: ['redis'], line: 1 },
      { module: 'os.path', names: ['p'], line: 2 },
      { module: 'app.db', names: ['session', 'e'], renamed: { e: 'engine' }, line: 3 },
      { module: '.', names: ['crud'], line: 4 },
    ])
  })

  it('reads a FastAPI route, its handler, and the calls inside it', async () => {
    const facts = await python(
      [
        '@router.post("/orders", status_code=201)',
        'async def create_order(body: OrderIn, repo: OrderRepo = Depends(get_repo)):',
        '    async with httpx.AsyncClient() as client:',
        '        await client.post(f"http://user:pw@payments:8080/pay/{body.id}?token=abc")',
        '    return await repo.save(body)',
      ].join('\n'),
    )
    const handler = 'create_order@2'
    expect(facts.annotations).toEqual([{ name: 'router.post', strings: ['/orders'], references: [], line: 1, on: handler }])
    expect(facts.symbols).toEqual([{ id: handler, name: 'create_order', kind: 'function', line: 2, endLine: 5, params: [{ name: 'body', type: 'OrderIn' }, { name: 'repo', type: 'OrderRepo' }] }])
    expect(facts.bindings).toContainEqual({ name: 'repo', from: 'get_repo', type: 'OrderRepo', line: 2, in: handler })
    expect(facts.bindings).toContainEqual({ name: 'client', from: 'httpx.AsyncClient', line: 3, in: handler })
    expect(facts.calls.filter((c) => /post|save/.test(c.callee)).map((c) => [c.callee, c.line, c.in])).toEqual([
      ['router.post', 1, undefined],
      ['client.post', 4, handler],
      ['repo.save', 5, handler],
    ])
    expect(facts.urls).toEqual([{ scheme: 'http', host: 'payments', port: 8080, path: '/pay/{}', line: 4, in: handler }])
  })

  it('attaches every stacked decorator, and class members to their class', async () => {
    const facts = await python('class Orders(Base, metaclass=M):\n    @app.get("/a")\n    @cached\n    def list(self):\n        return self.repo.all()\n')
    expect(facts.symbols).toEqual([
      { id: 'Orders@1', name: 'Orders', kind: 'class', line: 1, endLine: 5, bases: ['Base'] },
      { id: 'Orders.list@4', name: 'list', kind: 'function', line: 4, endLine: 5, parent: 'Orders@1' },
    ])
    expect(facts.annotations.map((a) => [a.name, a.on])).toEqual([['app.get', 'Orders.list@4'], ['cached', 'Orders.list@4']])
    expect(facts.calls.at(-1)).toMatchObject({ callee: 'repo.all', in: 'Orders.list@4' })
  })

  it('understands Annotated dependencies, inline and as an alias', async () => {
    const { bindings } = await python('SessionDep = Annotated[Session, Depends(get_db)]\ndef f(db: Annotated[AsyncSession, Depends(deps.get_db)]): ...\n')
    expect(bindings).toEqual([
      { name: 'SessionDep', from: 'get_db', type: 'Session', line: 1 },
      { name: 'db', from: 'deps.get_db', type: 'AsyncSession', line: 2, in: 'f@2' },
    ])
  })

  it('reads setting names but never their values', async () => {
    const facts = await python('KEY = os.environ["STRIPE_API_KEY"]\nurl = os.getenv("PAYMENTS_URL", "http://admin:s3cret@payments")\n')
    expect(facts.settings.map((s) => s.name)).toEqual(['STRIPE_API_KEY', 'PAYMENTS_URL'])
    expect(facts.urls).toEqual([{ scheme: 'http', host: 'payments', path: '', boundTo: 'url', line: 2 }])
  })
})

describe('Java', () => {
  it('reads a Spring controller: class and method annotations, injected types, calls', async () => {
    const facts = await java(
      [
        'package a;',
        'import org.springframework.web.bind.annotation.*;',
        'import a.repo.OwnerRepository;',
        '@RestController',
        '@RequestMapping("/owners")',
        'class OwnerResource {',
        '  private final OwnerRepository owners;',
        '  @GetMapping(value = "/{id}")',
        '  public Optional<Owner> find(@PathVariable("id") int id) {',
        '    return this.owners.findById(id).map(o -> enrich(o));',
        '  }',
        '}',
      ].join('\n'),
    )
    expect(facts.imports).toEqual([
      { module: 'org.springframework.web.bind.annotation.*', names: [], line: 2 },
      { module: 'a.repo.OwnerRepository', names: ['OwnerRepository'], line: 3 },
    ])
    expect(facts.annotations).toEqual([
      { name: 'RestController', strings: [], references: [], line: 4, on: 'OwnerResource@4' },
      { name: 'RequestMapping', strings: ['/owners'], references: [], line: 5, on: 'OwnerResource@4' },
      { name: 'GetMapping', strings: ['/{id}'], references: [], line: 8, on: 'OwnerResource.find@8' },
      { name: 'PathVariable', strings: ['id'], references: [], line: 9, on: 'OwnerResource.find@8' },
    ])
    expect(facts.bindings).toContainEqual({ name: 'owners', type: 'OwnerRepository', line: 7, in: 'OwnerResource@4' })
    const calls = facts.calls.map((c) => [c.callee, c.in])
    expect(calls).toContainEqual(['owners.findById', 'OwnerResource.find@8'])
    expect(calls).toContainEqual(['owners.findById().map', 'OwnerResource.find@8'])
    expect(calls).toContainEqual(['enrich', 'inline@10'])
    expect(facts.symbols.find((s) => s.id === 'inline@10')?.parent).toBe('OwnerResource.find@8')
  })

  it('reads repository interfaces, constructors, and typed locals', async () => {
    const facts = await java(
      'interface OrderRepo extends JpaRepository<Order, Long>, Custom {}\nclass S extends Base implements Handler<X> { S(OrderRepo r) { RestClient c = RestClient.create("http://x"); var k = new KafkaProducer<String, String>(p); } }',
    )
    expect(facts.symbols.filter((s) => s.kind === 'class').map((s) => [s.name, s.bases])).toEqual([
      ['OrderRepo', ['JpaRepository', 'Custom']],
      ['S', ['Base', 'Handler']],
    ])
    expect(facts.bindings.map(({ name, from, type }) => ({ name, from, type }))).toEqual([
      { name: 'r', from: undefined, type: 'OrderRepo' },
      { name: 'c', from: 'RestClient.create', type: 'RestClient' },
      { name: 'k', from: 'KafkaProducer', type: undefined },
    ])
  })

  it('reads chained web clients with the URL they call', async () => {
    const facts = await java('class C { Mono<X> get(int id) { return builder.build().get().uri("http://customers-service/owners/{ownerId}", id).retrieve(); } }')
    expect(facts.calls.find((c) => c.callee.endsWith('.uri'))).toMatchObject({ callee: 'builder.build().get().uri', strings: ['http://customers-service/owners/{ownerId}'] })
    expect(facts.urls[0]).toMatchObject({ host: 'customers-service', path: '/owners/{ownerId}' })
  })
})

describe('facts needed to follow calls between services', () => {
  it('keeps ports, named URL constants, path prefixes, and formatted URLs', async () => {
    const facts = await python(
      'BOOKINGS = "http://bookings:5003"\nPREFIX = "/api/v1"\nr1 = requests.get(f"{BOOKINGS}/b/{u}")\nr2 = requests.get("http://127.0.0.1:5001/movies/{}".format(m))\napp.run(port=5002)\n',
    )
    expect(facts.urls).toEqual([
      { scheme: 'http', host: 'bookings', port: 5003, path: '', boundTo: 'BOOKINGS', line: 1 },
      { scheme: 'http', host: '127.0.0.1', port: 5001, path: '/movies/{}', boundTo: 'r2', line: 4 },
    ])
    expect(facts.bindings).toContainEqual({ name: 'PREFIX', path: '/api/v1', line: 2 })
    expect(facts.calls.find((c) => c.line === 3)).toMatchObject({ strings: ['{}/b/{}'], references: ['BOOKINGS', 'u'] })
    expect(facts.calls.find((c) => c.line === 4 && c.callee === 'requests.get')?.strings).toEqual(['http://127.0.0.1:5001/movies/{}'])
    expect(facts.calls.find((c) => c.callee === 'app.run')?.ports).toEqual([5002])
  })

  it('keeps return types and injected configuration keys', async () => {
    expect((await python('def get_db() -> Generator[Session, None, None]: ...\n')).symbols[0]).toMatchObject({ name: 'get_db', returns: 'Session' })
    const facts = await java('class C { @Value("${payments.url:http://localhost}") private String payments; WebClient.Builder b; OrderRepo repo() { return r; } }')
    expect(facts.bindings).toContainEqual({ name: 'payments', type: 'String', configKey: 'payments.url', line: 1, in: 'C@1' })
    expect(facts.bindings).toContainEqual({ name: 'b', type: 'WebClient', line: 1, in: 'C@1' })
    expect(facts.symbols.find((s) => s.name === 'repo')?.returns).toBe('OrderRepo')
  })
})

describe('text helpers', () => {
  it('keeps only the call path', () => {
    expect(normalizeCallee('self.repo.find("a.b(c)", x[1]).first')).toBe('repo.find().first')
    expect(normalizeCallee('"""a ) b""".format')).toBe('format')
    expect(normalizeCallee('new HashMap<String, List<Order>>')).toBe('HashMap')
    expect(normalizeCallee('this::handle')).toBe('handle')
  })
  it('reduces types and URLs', () => {
    expect(['Optional[db.Session]', 'List<Order>', 'a.b.Repo', 'Repo | None', 'int[]'].map(simpleType)).toEqual(['Session', 'List', 'Repo', 'Repo', 'int'])
    expect(urlsIn('jdbc:mysql://root:pw@db:3306/shop?password=x')).toEqual([{ scheme: 'mysql', host: 'db', port: 3306, path: '/shop' }])
  })
})

describe('reading a repository', () => {
  const write = (files: Record<string, string>) => {
    const root = mkdtempSync(path.join(tmpdir(), 'artimus-code-'))
    for (const [name, text] of Object.entries(files)) {
      mkdirSync(path.dirname(path.join(root, name)), { recursive: true })
      writeFileSync(path.join(root, name), text)
    }
    return root
  }

  it('reports what it read, what it left out, and what it cannot read yet', async () => {
    const root = write({
      'app/main.py': 'x = 1\n',
      'app/broken.py': 'def ok(): return go()\nclass ((( \n',
      'tests/test_main.py': 'x = 1\n',
      'svc/src/main/java/org/samples/petclinic/Owner.java': 'class Owner {}',
      'svc/src/test/java/org/OwnerTest.java': 'class OwnerTest {}',
      'web/index.ts': 'export {}',
      'cmd/main.go': 'package main',
      'node_modules/x/index.js': '',
    })
    const { files, coverage } = await readCodebase(root)
    expect(files.map((f) => f.path)).toEqual(['app/broken.py', 'app/main.py', 'svc/src/main/java/org/samples/petclinic/Owner.java'])
    expect(coverage).toEqual({ read: { python: 2, java: 1 }, unread: { TypeScript: 1, Go: 1 }, excluded: 2, partial: ['app/broken.py'], failed: [] })
    expect(files[0]!.calls.map((c) => c.callee)).toContain('go')
  })

  it('gives the same facts every time', async () => {
    const root = write({ 'a.py': 'def f():\n    return g(lambda: h(), lambda: i())\n', 'B.java': 'class B { void f() { g(() -> h()); } }' })
    expect(await readCodebase(root)).toEqual(await readCodebase(root))
  })

  it('treats Java package names as code, not as sample folders', () => {
    expect(isProductionSource('svc/src/main/java/org/examples/docs/A.java')).toBe(true)
    expect(isProductionSource('examples/svc/src/main/java/org/A.java')).toBe(false)
    expect(isProductionSource('app/latest.py')).toBe(true)
  })

  it('says so when a repository is too large to read completely', () => {
    const root = write({ 'a.py': '', 'b.py': '', 'c.py': '' })
    const walk = readCandidateFiles(root, (p) => p.endsWith('.py'), 2)
    expect(walk.files).toHaveLength(2)
    expect(walk.skipped).toEqual(['c.py and everything after it (more than 2 files)'])
  })
})
