import { describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { readFlows } from '@artimus/aal-spec'
import { ingestDirectory } from '../src/index'
import { readSql } from '../src/code/queries'

async function flowsOf(files: Record<string, string>) {
  const dir = mkdtempSync(path.join(tmpdir(), 'artimus-queries-'))
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(dir, file)), { recursive: true })
    writeFileSync(path.join(dir, file), text)
  }
  return readFlows((await ingestDirectory(dir, { systemName: 'app' })).doc)
}
const PYTHON = { 'requirements.txt': 'apscheduler\nsqlalchemy\n' }
const job = (body: string, top = '') => ({
  ...PYTHON,
  'app.py': `from apscheduler.schedulers.blocking import BlockingScheduler
from sqlalchemy import create_engine, select, delete, text
from sqlalchemy.orm import Session
engine = create_engine("postgresql://db/app")
scheduler = BlockingScheduler()
${top}
@scheduler.scheduled_job("interval", minutes=5)
def run():
${body.split('\n').map((l) => `    ${l}`).join('\n')}
`,
})
const queries = async (files: Record<string, string>) => (await flowsOf(files)).find((f) => f.kind === 'schedule')!.steps.flatMap((s) => (s.query ? [`${s.query.kind}: ${s.query.text}`] : []))
const WITH = 'with engine.begin() as c:\n    '

describe('masking SQL', () => {
  it.each([
    ["select * from users where email = 'a@b.c' and pin = 123456 limit 10", "select * from users where email = '?' and pin = ? limit 10"],
    ["delete from t where at < now() - interval '90 days'", "delete from t where at < now() - interval '90 days'"],
    [`select "id" from "Order" where name = "bob"`, `select '?' from "Order" where name = '?'`],
    ["insert into t values ('it''s', $$raw$$, $x$tagged$x$)", "insert into t values ('?', '?', '?')"],
    ['update t set a = 1 -- old password: hunter2\n where b = 2 /* key */;', 'update t set a = 1 where b = 2'],
    ["select 1 from t where a = 'never closed", "select 1 from t where a = '?'"],
    // Escaped for Python or Java: the quotes are SQL's.
    ["select 1 from t where a = \\'x\\' and b = 2", "select 1 from t where a = '?' and b = 2"],
    // Ambiguous between databases: nothing after it is shown.
    ["select 1 from t where a = 'x\\\\' and b = 'hunter2'", "select 1 from t where a = '?' …"],
  ])('%s', (sql, masked) => expect(readSql(sql)).toEqual({ kind: 'sql', text: masked }))

  it.each(['hello world', 'update available', 'select', 'created_at', ''])('does not take %j for SQL', (text) => expect(readSql(text)).toBeUndefined())
})

describe('the query behind a database call', () => {
  it('finds SQL passed directly, wrapped, joined, and formatted', async () => {
    expect(await queries(job(`${WITH}c.execute(text("select a "\n        "from t"))`))).toEqual(['sql: select a from t'])
    expect(await queries(job(`${WITH}c.execute(f"delete from {table} where id = {x}")`))).toEqual(['sql: delete from {} where id = {}'])
    expect(await queries(job(`${WITH}c.execute("select a from " + table + " where b = 1")`))).toEqual(['sql: select a from {} where b = 1'])
    expect(await queries(job(`${WITH}c.execute("select a from t where b = %s" % value)`))).toEqual(['sql: select a from t where b = %s'])
  })

  it('finds a statement kept in a constant or a variable, here or in another file', async () => {
    expect(await queries(job(`${WITH}c.execute(text(CLEANUP))`, 'CLEANUP = "delete from old"'))).toEqual(['sql: delete from old'])
    expect(await queries(job(`sql = "select 1 from t"\n${WITH}c.execute(sql)`))).toEqual(['sql: select 1 from t'])
    expect(await queries(job(`stmt = delete(Report).where(Report.owner == "bob")\n${WITH}c.execute(stmt)`))).toEqual(['code: delete(Report).where(Report.owner == "…")'])
    expect(await queries({ ...job(`${WITH}c.execute(CLEANUP)`, 'from sql import CLEANUP'), 'sql.py': 'CLEANUP = "delete from old"\n' })).toEqual(['sql: delete from old'])
  })

  it('does not mistake a local value for a constant of the same name', async () => {
    expect(await queries(job(`CLEANUP = build()\n${WITH}c.execute(CLEANUP)`, 'CLEANUP = "delete from old"'))).toEqual(['code: c.execute(CLEANUP)'])
  })

  it('shows the code when a library builds the query, once per query', async () => {
    const files = job('with Session(engine) as s:\n    s.query(Report).filter(Report.state == "done").delete()\n    s.query(Draft).delete()')
    expect(await queries(files)).toEqual(['code: s.query(Report).filter(Report.state == "…").delete()', 'code: s.query(Draft).delete()'])
  })

  it('reads queries declared on Java repository methods', async () => {
    const flows = await flowsOf({
      'pom.xml': '<project><artifactId>app</artifactId><dependencies><dependency><artifactId>spring-boot-starter-data-jpa</artifactId></dependency></dependencies></project>',
      'src/main/java/app/Jobs.java': `package app;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
@Component
public class Jobs {
  private final ReportRepository reports;
  Jobs(ReportRepository reports) { this.reports = reports; }
  /**
   * Removes reports nobody opened. Runs at night.
   * @see ReportRepository
   */
  @Scheduled(cron = "0 0 2 * * *")
  public void cleanup() { reports.removeOld(30); reports.deleteByOwnerIsNull(); }
}`,
      'src/main/java/app/ReportRepository.java': `package app;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
public interface ReportRepository extends JpaRepository<Report, Long> {
  @Query(value = "delete from Report r " + "where r.state = 'old' and r.age > ?1")
  void removeOld(int age);
  void deleteByOwnerIsNull();
}`,
    })
    const cleanup = flows.find((f) => f.kind === 'schedule')!
    expect(cleanup.description).toBe('Removes reports nobody opened.')
    expect(cleanup.steps.filter((s) => s.query).map((s) => [s.in, s.query!.text])).toEqual([
      ['Jobs.cleanup', "delete from Report r where r.state = '?' and r.age > ?1"],
      ['Jobs.cleanup', 'reports.deleteByOwnerIsNull()'],
    ])
  })
})

describe('Django', () => {
  it('follows a model with its own manager', async () => {
    const files = {
      'requirements.txt': 'django\n',
      'shop/models.py': `from django.db import models
class ProfileManager(models.Manager["Profile"]):
    def active(self): return self.filter(active=True)
class Profile(models.Model):
    objects = ProfileManager()
    def label(self): return self.name.upper()
    def mark(self): Profile.objects.filter(id=self.id).delete()
`,
      'shop/jobs.py': `from apscheduler.schedulers.blocking import BlockingScheduler
from shop.models import Profile
scheduler = BlockingScheduler()
@scheduler.scheduled_job("interval", minutes=5)
def remind():
    Profile.objects.filter(name="bob").update(sent=True)
    profile = Profile.objects.first()
    profile.label()
    profile.mark()
`,
    }
    expect(await queries(files)).toEqual(['code: Profile.objects.filter(name="…").update(sent=True)', 'code: Profile.objects.first()', 'code: Profile.objects.filter(id=self.id).delete()'])
  })
})

describe('what a job is for', () => {
  const described = async (docstring: string) => (await flowsOf(job(`${docstring}\npass`))).find((f) => f.kind === 'schedule')!.description
  it('takes the first sentence of its documentation', async () => {
    expect(await described('"""Send the weekly digest.\n\nLonger story.\n"""')).toBe('Send the weekly digest.')
    expect(await described('x = 1')).toBeUndefined()
  })
  it('leaves out anything that looks like a credential', async () => {
    expect(await described('"""Uses password: hunter2 for now."""')).toBeUndefined()
    expect(await described('"""Pushes with key AKIA1234567890ABCDEF to storage."""')).toBe('Pushes with key … to storage.')
  })
})
