import { describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { ingestDirectory } from '../src/index'

const SECRET = 'planted-literal-9f3c'
/** Every way a task, store, or outside call reaches the diagram, with a literal next to it. */
const FILES: Record<string, string> = {
  'shop/requirements.txt': 'fastapi\ncelery\nredis\nsqlalchemy\nhttpx\n',
  'shop/tasks.py': `import httpx
from celery import Celery
celery = Celery("shop", broker="amqp://user:${SECRET}@mq", backend="${SECRET}")

@celery.task
def send_receipt(order):
    httpx.post("https://api.mailer.io/send", headers={"Authorization": "${SECRET}"}, auth=("${SECRET}", "x"))
`,
  'shop/main.py': `import redis
from fastapi import FastAPI
from sqlalchemy import create_engine
from .tasks import send_receipt
app = FastAPI()
cache = redis.Redis(host="cache", password="${SECRET}")
engine = create_engine("postgresql://app:${SECRET}@db/shop")

@app.post("/orders")
def create_order(order: dict):
    """Uses token=${SECRET} for now."""
    cache.set("last", "${SECRET}")
    engine.execute("insert into orders values ('${SECRET}') -- ${SECRET}")
    engine.execute(f"select * from orders where token = '${SECRET}'", {"k": "${SECRET}"})
    send_receipt.delay(order)
`,
}

describe('ingest output', () => {
  it('holds no literals from the source, and only the documented provenance fields', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'artimus-leaks-'))
    for (const [file, text] of Object.entries(FILES)) {
      mkdirSync(path.dirname(path.join(dir, file)), { recursive: true })
      writeFileSync(path.join(dir, file), text)
    }
    const { doc } = await ingestDirectory(dir, { systemName: 'shop' })
    // Guard against passing because nothing was found.
    expect(doc.components.map((c) => c.type)).toEqual(expect.arrayContaining(['message_queue', 'cache', 'relational_database']))
    expect(JSON.stringify(doc)).not.toContain(SECRET)
    for (const { metadata } of [...doc.components, ...doc.connections]) {
      if (metadata.source) expect(Object.keys(metadata.source).sort()).toEqual(['confidence', 'detector', 'evidence', 'file', 'line'])
    }
  })
})
