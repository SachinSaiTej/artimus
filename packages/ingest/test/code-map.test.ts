import { beforeAll, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { parseAalDocument, readCodeMap, readFlows, serializeAalDocument, type AalDocument, type CodeMethod, type CodeService } from '@artimus/aal-spec'
import { ingestDirectory, mergeIngest } from '../src/index'
import { typeText } from '../src/code/facts'

const SECRET = 'planted-literal-9f3c'

async function ingest(files: Record<string, string>): Promise<AalDocument> {
  const dir = mkdtempSync(path.join(tmpdir(), 'artimus-code-map-'))
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(dir, file)), { recursive: true })
    writeFileSync(path.join(dir, file), text)
  }
  return (await ingestDirectory(dir, { systemName: 'orders' })).doc
}
const unitOf = (service: CodeService, id: string) => service.units.find((u) => u.id === id)!
const methodOf = (service: CodeService, id: string): CodeMethod => service.units.flatMap((u) => u.methods).find((m) => m.id === id)!

const JAVA: Record<string, string> = {
  'pom.xml': '<project><artifactId>orders</artifactId><dependencies><dependency><artifactId>postgresql</artifactId></dependency></dependencies></project>',
  'src/main/java/shop/OrderController.java': `package shop;
import org.springframework.web.bind.annotation.*;
@RestController
public class OrderController {
  private final OrderService orders;
  OrderController(OrderService orders) { this.orders = orders; }
  @PostMapping("/orders")
  public Order create(@RequestBody Order order, @RequestHeader(defaultValue = "${SECRET}") String key) { return orders.place(order); }
}`,
  'src/main/java/shop/OrderService.java': `package shop;
import org.springframework.stereotype.Service;
@Service
public class OrderService {
  private OrderRepository repository;
  private Pricing pricing;
  private Notifier notifier;
  public Order place(Order order) {
    pricing.price(order);
    notifier.tell(order, "${SECRET}");
    order.getId();
    return repository.save(order);
  }
}`,
  'src/main/java/shop/OrderRepository.java': `package shop;
import org.springframework.data.jpa.repository.JpaRepository;
public interface OrderRepository extends JpaRepository<Order, String> {}`,
  'src/main/java/shop/Pricing.java': `package shop;
public interface Pricing { long price(Order order); }`,
  'src/main/java/shop/PlainPricing.java': `package shop;
public class PlainPricing implements Pricing { public long price(Order order) { return 1; } }`,
  'src/main/java/shop/SalePricing.java': `package shop;
public class SalePricing implements Pricing { public long price(Order order) { return 0; } }`,
  'src/main/java/shop/Notifier.java': `package shop;
public class Notifier {
  public void tell(Order order) { }
  public void tell(Order order, String... words) { }
  public void tell(Order order, String word) { }
}`,
  'src/main/java/shop/Order.java': `package shop;
import jakarta.persistence.Entity;
@Entity
public class Order { private String id; public String getId() { return id; } public void setId(String id) { this.id = id; } }`,
  'src/main/java/shop/Unrelated.java': `package shop;
public class Unrelated { public void work() { helper(); } private void helper() { } }`,
}

const PYTHON: Record<string, string> = {
  'requirements.txt': 'fastapi\nasyncpg\n',
  'app/main.py': `from typing import Annotated, Literal
from fastapi import Depends, FastAPI, Header
from . import stock
app = FastAPI()

def signed_in(key: Annotated[str, Header("${SECRET}")] = "${SECRET}"):
    return key

@app.get("/stock/{sku}")
async def read_stock(sku: str, mode: Literal["${SECRET}"] = "x", *, user=Depends(signed_in), **rest) -> dict[str, int]:
    return await stock.available(sku)
`,
  'app/stock.py': `import asyncpg
pool: asyncpg.Pool

async def available(sku: str) -> int | None:
    def rounded(n):
        return n
    return await pool.fetchval("select n from stock where key = '${SECRET}'", sku)

def refill(source):
    source.available()
`,
}

describe('code map of a Java service', () => {
  let doc: AalDocument
  let service: CodeService
  beforeAll(async () => {
    doc = await ingest(JAVA)
    service = readCodeMap(doc)[0]!
  })

  it('groups classes by what the code shows they do', () => {
    expect(Object.fromEntries(service.units.map((u) => [u.name, u.role]))).toEqual({
      OrderController: 'entry', OrderService: 'logic', OrderRepository: 'data', Pricing: 'logic', PlainPricing: 'logic', SalePricing: 'logic', Notifier: 'logic', Order: 'other', Unrelated: 'other',
    })
    expect(service.units.filter((u) => u.minor).map((u) => [u.name, u.minor])).toEqual([['Order', 'data']])
  })

  it('keeps signatures without annotations, and names the API a method handles', () => {
    expect(methodOf(service, 'OrderController.create')).toMatchObject({ params: [{ name: 'order', type: 'Order' }, { name: 'key', type: 'String' }], returns: 'Order', entry: ['POST /orders'], line: 8 })
    expect(readFlows(doc)[0]).toMatchObject({ name: 'POST /orders', handler: { component: service.components[0], method: 'OrderController.create' } })
  })

  it('lists every implementation, picks the overload that fits, and goes through the repository', () => {
    const calls = methodOf(service, 'OrderService.place').calls
    expect(calls.map((c) => c.to)).toEqual([['PlainPricing.price', 'SalePricing.price'], expect.arrayContaining(['Notifier.tell~3']), ['Order.getId'], ['OrderRepository.save']])
    expect(methodOf(service, 'Order.getId').minor).toBe(true)
    expect(methodOf(service, 'OrderRepository.save')).toMatchObject({ inherited: true, calls: [{ reach: { label: 'save' } }] })
    expect(unitOf(service, 'SalePricing').bases).toEqual([{ name: 'Pricing', unit: 'Pricing' }])
  })

  it('survives saving, and a re-ingest replaces it under the kept component ids', async () => {
    const saved = parseAalDocument(JSON.parse(serializeAalDocument(doc)))
    expect(saved.ok && readCodeMap(saved.document)).toEqual([service])
    const renamed: AalDocument = JSON.parse(JSON.stringify(doc).replaceAll(`"${service.components[0]}"`, '"my-id"'))
    const merged = (await mergeIngest(renamed, doc)).doc
    expect(readCodeMap(merged)[0]!.components[0]).toBe('my-id')
    expect(readFlows(merged)[0]!.handler!.component).toBe('my-id')
  })
})

describe('code map of Python files', () => {
  it('uses the file as the box, follows dependencies, and says what it cannot follow', async () => {
    const service = readCodeMap(await ingest(PYTHON))[0]!
    expect(service.units.map((u) => [u.id, u.kind, u.role])).toEqual([['app/main.py', 'file', 'entry'], ['app/stock.py', 'file', 'data']])
    const read = methodOf(service, 'app/main.py.read_stock')
    expect(read.params).toEqual([{ name: 'sku', type: 'str' }, { name: 'mode', type: 'Literal' }, { name: 'user' }, { name: '**rest' }])
    expect(read.returns).toBe('dict[str, int]')
    expect(read.calls.map((c) => c.to)).toEqual([['app/main.py.signed_in'], ['app/stock.py.available']])
    expect(methodOf(service, 'app/stock.py.available').calls).toMatchObject([{ reach: { label: 'fetchval' } }])
    expect(methodOf(service, 'app/stock.py.available.rounded').name).toBe('available.rounded')
    expect(methodOf(service, 'app/stock.py.refill').calls).toEqual([{ line: 10, gap: 'source.available()' }])
  })
})

it('holds no literals from the source', async () => {
  for (const files of [JAVA, PYTHON]) {
    const doc = await ingest(files)
    expect(readCodeMap(doc)[0]!.units.length).toBeGreaterThan(1)
    expect(JSON.stringify(doc)).not.toContain(SECRET)
  }
})

it.each([
  ['Annotated[str, Header("x")]', 'str'],
  ['"Order"', 'Order'],
  ['Map<String,List<Order>>', 'Map<String, List<Order>>'],
  ['int|None', 'int | None'],
  ['Annotated[dict[str, int], Body(example="x")]', 'dict[str, int]'],
  ['conint(gt="x")', undefined],
])('shows the type %s as %s', (raw, shown) => expect(typeText(raw)).toBe(shown))
