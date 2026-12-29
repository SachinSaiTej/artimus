import { describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { readFlows } from '@artimus/aal-spec'
import { ingestDirectory } from '../src/index'

/** One microservice per repository: Kafka and the other services are outside it. */
async function ingest(files: Record<string, string>) {
  const dir = mkdtempSync(path.join(tmpdir(), 'artimus-service-'))
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(dir, file)), { recursive: true })
    writeFileSync(path.join(dir, file), text)
  }
  const { doc } = await ingestDirectory(dir, { systemName: 'stock' })
  const flows = readFlows(doc)
  const labels = (name: string) => flows.find((f) => f.name === name)?.steps.map((s) => s.query?.text ?? s.label)
  return { doc, flows, labels }
}

describe('a repository with one service', () => {
  it('reads every topic of a consumer, a shared asyncpg pool, and the full name of a service it calls', async () => {
    const { doc, flows, labels } = await ingest({
      'requirements.txt': 'fastapi\naiokafka\nasyncpg\nhttpx\n',
      'docker-compose.yml': 'services:\n  stock-service:\n    build: .\n    environment:\n      ORDER_SERVICE_URL: http://order-service:8080\n      CARRIER_API_URL: http://partners:9000\n',
      'app/__init__.py': '',
      'app/db.py': 'import asyncpg\npool: asyncpg.Pool | None = None\nasync def start():\n    global pool\n    pool = await asyncpg.create_pool("postgresql://db/stock")\n',
      'app/main.py': `import json, os
import httpx
from aiokafka import AIOKafkaConsumer
from fastapi import FastAPI
from . import db
app = FastAPI()
ORDER_SERVICE_URL = os.environ["ORDER_SERVICE_URL"]
CARRIER_API_URL = os.environ["CARRIER_API_URL"]

@app.get("/api/stock/{sku}")
async def get_stock(sku: str):
    async with db.pool.acquire() as connection:
        return await connection.fetchval("select available from stock where sku = $1", sku)

async def consume():
    consumer = AIOKafkaConsumer("order.placed", "order.cancelled", bootstrap_servers="kafka:9092", group_id="stock")
    async for message in consumer:
        event = json.loads(message.value)
        async with httpx.AsyncClient() as client:
            await client.get(f"{ORDER_SERVICE_URL}/api/orders/{event['id']}")
            await client.post(f"{CARRIER_API_URL}/v1/labels")
`,
    })
    expect(labels('GET /api/stock/{sku}')).toEqual(['select available from stock where sku = $1'])
    expect(flows.filter((f) => f.kind === 'message').map((f) => f.name)).toEqual(['consume order.placed', 'consume order.cancelled'])
    expect(flows.find((f) => f.name === 'consume order.cancelled')!.gaps).toEqual(['One function handles order.placed, order.cancelled: the steps of all of them are listed'])
    expect(doc.components.map((c) => c.name)).toEqual(expect.arrayContaining(['order-service', 'carrier', 'Kafka']))
  })

  it('reads several topics of a Spring listener and leaves its group out', async () => {
    const { flows } = await ingest({
      'pom.xml': '<project><artifactId>orders</artifactId><dependencies><dependency><groupId>org.springframework.kafka</groupId><artifactId>spring-kafka</artifactId></dependency></dependencies></project>',
      'src/main/java/shop/Listeners.java': `package shop;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Component;
@Component
public class Listeners {
    @KafkaListener(topics = {"payment.failed", "inventory.rejected"}, groupId = "orders")
    public void onProblem(String message) { }
    @KafkaListener(id = "x", topics = "payment.completed")
    public void onPaid(String message) { }
}
`,
    })
    expect(flows.map((f) => f.name)).toEqual(['consume payment.failed', 'consume inventory.rejected', 'consume payment.completed'])
  })

  it('reads MongoDB collections taken by name, and not the data that comes out of them', async () => {
    const { labels } = await ingest({
      'requirements.txt': 'fastapi\npymongo\n',
      'main.py': `import json
from fastapi import FastAPI
from pymongo import MongoClient
app = FastAPI()
messages = MongoClient("mongodb://db")["shop"]["messages"]

@app.get("/messages")
def list_messages():
    found = messages.find_one({"status": "sent"})
    return json.loads(found)
`,
    })
    expect(labels('GET /messages')).toEqual(['messages.find_one({"status": "…"})'])
  })
})
