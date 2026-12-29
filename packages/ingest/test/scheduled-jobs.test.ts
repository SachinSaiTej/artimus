import { describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { readFlows, type AalDocument } from '@artimus/aal-spec'
import { ingestDirectory } from '../src/index'
import { describeAwsSchedule, describeCron, describeInterval } from '../src/code/timing'

function repo(files: Record<string, string>): string {
  const dir = path.join(mkdtempSync(path.join(tmpdir(), 'artimus-jobs-')), 'app')
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(dir, file)), { recursive: true })
    writeFileSync(path.join(dir, file), text)
  }
  return dir
}
const ingest = async (files: Record<string, string>) => (await ingestDirectory(repo(files), { systemName: 'app' })).doc
const jobs = (doc: AalDocument) => Object.fromEntries(readFlows(doc).filter((f) => f.kind === 'schedule').map((f) => [f.name, f.timing]))
const nameOf = (doc: AalDocument, id: string) => doc.components.find((c) => c.id === id)?.name
const steps = (doc: AalDocument, name: string) => readFlows(doc).find((f) => f.name === name)!.steps.map((s) => `${nameOf(doc, s.from)}->${nameOf(doc, s.to)}`)
const links = (doc: AalDocument) => doc.connections.map((k) => `${nameOf(doc, k.from)}->${nameOf(doc, k.to)}`).sort()

describe('timing in plain words', () => {
  it.each([
    [0.5, 'every 500 ms'], [1, 'every second'], [30, 'every 30 seconds'], [60, 'every minute'], [90, 'every 90 seconds'], [300, 'every 5 minutes'], [3600, 'every hour'], [5400, 'every 90 minutes'], [86400, 'every day'], [604800, 'every week'],
  ])('%s seconds → %s', (seconds, words) => expect(describeInterval(seconds)).toBe(words))

  it.each([
    ['*/5 * * * *', 'every 5 minutes'], ['0 * * * *', 'every hour'], ['15 */2 * * *', 'every 2 hours at :15'], ['30 3 * * *', 'every day at 03:30'],
    ['0 9 * * 1-5', 'Monday to Friday at 09:00'], ['0 9 * * MON', 'every Monday at 09:00'], ['0 0 * * 0', 'every Sunday at 00:00'], ['0 0 1 * *', 'day 1 of every month at 00:00'], ['@daily', 'every day at 00:00'],
    // Spring and Quartz put seconds first.
    ['0 0/10 * * * ?', 'every 10 minutes'], ['*/15 * * * * *', 'every 15 seconds'], ['0 0 2 * * *', 'every day at 02:00'],
    // Weekday numbers differ between Spring and Quartz: shown as written.
    ['0 0 9 ? * 2', 'cron 0 0 9 ? * 2'], ['0 0 9 ? * 1-5', 'cron 0 0 9 ? * 1-5'], ['5,35 8-18 * * *', 'cron 5,35 8-18 * * *'], ['nonsense', 'cron nonsense'],
  ])('%s → %s', (cron, words) => expect(describeCron(cron)).toBe(words))

  it('reads AWS schedules', () => {
    expect(['rate(1 hour)', 'rate(5 minutes)', 'cron(0 12 * * ? *)', 'cron(0 12 ? * 2 *)'].map(describeAwsSchedule)).toEqual(['every hour', 'every 5 minutes', 'every day at 12:00', 'cron(0 12 ? * 2 *)'])
  })
})

describe('scheduled jobs in Python', () => {
  it('shows APScheduler jobs next to the API, with their path', async () => {
    const doc = await ingest({
      'requirements.txt': 'fastapi\napscheduler\nhttpx\n',
      'main.py': `
from fastapi import FastAPI
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from apscheduler.triggers.cron import CronTrigger
from apscheduler.triggers.interval import IntervalTrigger
import httpx, os
from jobs import cleanup, report, weekly, once
app = FastAPI()
scheduler = AsyncIOScheduler()
SYNC_EVERY = 2 * 60

@app.get("/health")
def health(): return {}

@scheduler.scheduled_job("interval", minutes=5)
def refresh_rates():
    httpx.get("https://api.rates.io/latest")

scheduler.add_job(cleanup, "cron", hour=3, minute=30)
scheduler.add_job(report, CronTrigger(day_of_week="mon", hour=9))
scheduler.add_job(weekly, "cron", day_of_week=0)
scheduler.add_job(sync, IntervalTrigger(seconds=SYNC_EVERY))
scheduler.add_job(poll, "interval", seconds=int(os.getenv("POLL_SECONDS", "45")))
scheduler.add_job(once, "date", run_date="2030-01-01")

def sync(): pass
def poll(): pass
`,
      'jobs.py': 'def cleanup(): pass\ndef report(): pass\ndef weekly(): pass\ndef once(): pass\n',
    })
    expect(jobs(doc)).toEqual({
      refresh_rates: 'every 5 minutes', cleanup: 'every day at 03:30', report: 'every Monday at 09:00', weekly: 'every Monday at 00:00',
      sync: 'every 2 minutes', poll: 'every 45 seconds (default; set by POLL_SECONDS)',
    })
    expect(links(doc)).toEqual(['Users->app', 'app timers->app', 'app->api.rates.io'])
    expect(steps(doc, 'refresh_rates')).toEqual(['app timers->app', 'app->api.rates.io'])
    const timers = doc.components.find((c) => c.name === 'app timers')!
    expect(timers.type).toBe('scheduler')
    expect(timers.metadata.schedules).toHaveLength(6)
  })

  it('sends Celery beat jobs through the queue to the worker', async () => {
    const doc = await ingest({
      'requirements.txt': 'celery\nrequests\nfastapi\n',
      'main.py': 'from fastapi import FastAPI\napp = FastAPI()\n@app.get("/x")\ndef x(): return 1\n',
      'tasks.py': `
from celery import Celery
from celery.schedules import crontab
from datetime import timedelta
import requests
celery = Celery("tasks", broker="redis://localhost")
celery.conf.beat_schedule = {
    "digest": {"task": "tasks.send_digest", "schedule": crontab(minute=0, hour=8)},
    "sweep": {"task": "tasks.sweep", "schedule": timedelta(minutes=10)},
    "ping": {"task": "tasks.ping", "schedule": 30.0},
    "tick": {"task": "tasks.tick", "schedule": crontab(minute="*/15")},
}
@celery.task
def send_digest():
    requests.post("https://mail.vendor.io/send")
@celery.task
def sweep(): pass
@celery.task
def ping(): pass
@celery.task
def tick(): pass
`,
    })
    expect(jobs(doc)).toEqual({ send_digest: 'every day at 08:00', sweep: 'every 10 minutes', ping: 'every 30 seconds', tick: 'every 15 minutes' })
    const path = steps(doc, 'send_digest')
    expect(path[0]).toMatch(/^app timers->/)
    expect(path[1]).toMatch(/->app worker$/)
    expect(path[2]).toBe('app worker->mail.vendor.io')
  })

  it('reads the schedule library, repeat_every, and django-crontab', async () => {
    const doc = await ingest({
      'requirements.txt': 'schedule\nfastapi\nfastapi-utils\n',
      'main.py': `
import schedule, time
from fastapi import FastAPI
from fastapi_utils.tasks import repeat_every
app = FastAPI()
@app.on_event("startup")
@repeat_every(seconds=60 * 60)
def warm(): pass
def a(): pass
def b(): pass
def c(): pass
schedule.every(10).minutes.do(a)
schedule.every().day.at("10:30").do(b)
schedule.every().monday.do(c)
CRONJOBS = [("*/5 * * * *", "main.d")]
def d(): pass
def runner():
    while True:
        schedule.run_pending()
        time.sleep(1)
`,
    })
    expect(jobs(doc)).toEqual({ warm: 'every hour', a: 'every 10 minutes', b: 'every day at 10:30', c: 'every week', d: 'every 5 minutes' })
  })

  it('shows background loops, but not retries, streams, or loops that end', async () => {
    const doc = await ingest({
      'requirements.txt': 'fastapi\nhttpx\n',
      'main.py': `
import asyncio, time, httpx
from fastapi import FastAPI
app = FastAPI()
@app.on_event("startup")
async def start():
    asyncio.create_task(watch_prices())
def ticker():
    while not stop.is_set():
        if paused():
            return
        while True:
            if done():
                break
        tick()
        stop.wait(5)
async def watch_prices():
    while True:
        try:
            httpx.get("https://api.prices.io/all")
        except Exception:
            await asyncio.sleep(1)
        await asyncio.sleep(30)
def tail():
    while True:
        read_line()
        time.sleep(0.2)
def serve():
    while True:
        logger.info("alive")
        time.sleep(3600)
def connect():
    while True:
        try:
            open_it()
            break
        except Exception:
            time.sleep(5)
@app.get("/stream")
def stream():
    def events():
        while True:
            yield "x"
            time.sleep(1)
    return events()
`,
    })
    expect(jobs(doc)).toEqual({ ticker: 'every 5 seconds', watch_prices: 'every 30 seconds' })
    expect(steps(doc, 'watch_prices')).toEqual(['app timers->app', 'app->api.prices.io'])
  })

  it('shows a script that only loops, and still gives it something to simulate', async () => {
    const doc = await ingest({
      'requirements.txt': 'requests\n',
      'main.py': 'import time, requests\ndef pull():\n    requests.get("https://feed.vendor.io/items")\nif __name__ == "__main__":\n    while True:\n        pull()\n        time.sleep(600)\n',
    })
    expect(jobs(doc)).toEqual({ pull: 'every 10 minutes' })
    expect(steps(doc, 'pull')).toEqual(['app timers->app', 'app->feed.vendor.io'])
    expect(doc.scenarios[0]!.workload!.entryComponentId).toBe(doc.components.find((c) => c.type === 'scheduler')!.id)
  })
})

describe('jobs with awkward names and places', () => {
  it('keeps same-named jobs apart and finds a beat schedule returned by a function', async () => {
    const command = (n: number) => `import time\nclass Command:\n    def handle(self):\n        while not self.shutdown:\n            self.step()\n            for _ in range(${n}):\n                time.sleep(1)\n    def step(self): pass\n`
    const doc = await ingest({
      'requirements.txt': 'celery\nfastapi\n',
      'main.py': 'from fastapi import FastAPI\napp = FastAPI()\n@app.get("/x")\ndef x(): return 1\n',
      'sendalerts.py': command(2),
      'sendreports.py': command(60),
      'beat.py': 'from celery import shared_task\nfrom celery.schedules import schedule\ndef local():\n    return {"a": {"task": "sweep", "schedule": schedule(30)}, "b": {"task": "x"}}\n@shared_task(name="sweep")\ndef sweep_all(): pass\n',
    })
    expect(jobs(doc)).toEqual({ sendalerts: 'every 2 seconds', sendreports: 'every minute', sweep_all: 'every 30 seconds' })
  })
})

describe('scheduled jobs in Java', () => {
  const pom = '<project><artifactId>app</artifactId><dependencies><dependency><artifactId>spring-boot-starter-web</artifactId></dependency></dependencies></project>'

  it('reads Spring schedules, including timing kept in configuration', async () => {
    const doc = await ingest({
      'pom.xml': pom,
      'src/main/resources/application.yml': 'jobs:\n  sync:\n    rate: 120000\n  report:\n    cron: "0 0 6 * * *"\n',
      'src/main/java/a/Jobs.java': `package a;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.web.client.RestTemplate;
import java.util.concurrent.TimeUnit;
class Jobs {
  private static final long HOUR = 60 * 60 * 1000L;
  private final RestTemplate http = new RestTemplate();
  @Scheduled(fixedRate = 5000) void beat() { http.getForObject("https://api.vendor.io/beat", String.class); }
  @Scheduled(fixedDelay = HOUR) void hourly() {}
  @Scheduled(fixedDelay = 2, timeUnit = TimeUnit.MINUTES) void two() {}
  @Scheduled(cron = "0 0 2 * * *") void nightly() {}
  @Scheduled(cron = "\${jobs.report.cron}") void report() {}
  @Scheduled(fixedRateString = "\${jobs.sync.rate}") void sync() {}
  @Scheduled(fixedDelayString = "\${jobs.other:30000}") void other() {}
  @Scheduled(cron = "\${jobs.hidden}") void hidden() {}
}`,
      'src/main/java/a/Api.java': 'package a;\nimport org.springframework.web.bind.annotation.*;\n@RestController class Api { @GetMapping("/x") String x() { return "x"; } }',
    })
    expect(jobs(doc)).toEqual({
      beat: 'every 5 seconds', hourly: 'every hour', two: 'every 2 minutes', nightly: 'every day at 02:00', report: 'every day at 06:00', sync: 'every 2 minutes',
      other: 'every 30 seconds (default; set by jobs.other)', hidden: 'timing set by jobs.hidden',
    })
    expect(steps(doc, 'beat')).toEqual(['app timers->app', 'app->api.vendor.io'])
  })

  it('reads executors, Quartz, and loops', async () => {
    const doc = await ingest({
      'pom.xml': pom,
      'src/main/java/a/Work.java': `package a;
import java.util.concurrent.*;
import org.quartz.*;
class Work {
  void setup(ScheduledExecutorService pool) {
    pool.scheduleAtFixedRate(this::flush, 0, 15, TimeUnit.SECONDS);
    JobDetail job = JobBuilder.newJob(CleanupJob.class).build();
    Trigger t = TriggerBuilder.newTrigger().withSchedule(CronScheduleBuilder.cronSchedule("0 0/30 * * * ?")).build();
  }
  void flush() {}
  void drain() throws Exception { while (true) { flush(); Thread.sleep(2000); } }
}
class CleanupJob implements Job { public void execute(JobExecutionContext c) {} }`,
      'src/main/java/a/Api.java': 'package a;\nimport org.springframework.web.bind.annotation.*;\n@RestController class Api { @GetMapping("/x") String x() { return "x"; } }',
    })
    expect(jobs(doc)).toEqual({ flush: 'every 15 seconds', CleanupJob: 'every 30 minutes', drain: 'every 2 seconds' })
  })
})

describe('the sample with jobs', () => {
  it('shows every job with its path', async () => {
    const { doc, report } = await ingestDirectory(path.resolve(import.meta.dirname, '../fixtures/code/jobs'))
    expect(report.jobs).toEqual([
      { name: 'refresh_rates', timing: 'every 5 minutes', component: 'reports timers' },
      { name: 'delete_old_reports', timing: 'every day at 03:30', component: 'reports timers' },
      { name: 'watch_status', timing: 'every 30 seconds', component: 'reports timers' },
      { name: 'send_digest', timing: 'Monday to Friday at 08:00', component: 'reports timers' },
    ])
    expect(steps(doc, 'delete_old_reports')).toEqual(['reports timers->reports', 'reports->PostgreSQL'])
    expect(links(doc)).toContain('Users->reports')
    expect(report.issues).toEqual([])
  })
})

describe('scheduled jobs in manifests', () => {
  it('shows the timing of a Kubernetes CronJob and an AWS rule', async () => {
    const doc = await ingest({
      'cron.yaml': 'apiVersion: batch/v1\nkind: CronJob\nmetadata:\n  name: backup\nspec:\n  schedule: "0 1 * * *"\n  jobTemplate:\n    spec:\n      template:\n        spec:\n          containers:\n            - name: backup\n              image: acme/backup:1\n',
      'main.tf': 'resource "aws_cloudwatch_event_rule" "tick" {\n  schedule_expression = "rate(5 minutes)"\n}\nresource "aws_cloudwatch_event_rule" "filter" {\n  event_pattern = "{}"\n}\n',
    })
    expect(doc.components.map((c) => [c.name, c.type, c.metadata.schedules]).sort()).toEqual([
      ['backup', 'scheduler', [{ name: 'backup', timing: 'every day at 01:00' }]],
      ['tick', 'scheduler', [{ name: 'tick', timing: 'every 5 minutes' }]],
    ])
  })
})
