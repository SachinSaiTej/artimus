import { describe, expect, it } from 'vitest'
import type { AalFlow, AalFlowStep } from '@artimus/aal-spec'
import { flowActions, stepAction } from '../src/editor/flow-summary'

const nameOf = (id: string) => ({ db: 'Reports DB', api: 'Reports', mail: 'api.mail.io', queue: 'RabbitMQ', clock: 'timers', worker: 'worker' })[id] ?? id
const sql = (text: string): AalFlowStep => ({ from: 'api', to: 'db', label: 'execute', query: { kind: 'sql', text } })
const code = (label: string, text: string): AalFlowStep => ({ from: 'api', to: 'db', label, query: { kind: 'code', text } })

describe('what a step does, in plain words', () => {
  it.each([
    ['select * from reports where id = ?', 'Reads reports'],
    ['select * from orders o join "users" u on u.id = o.user_id', 'Reads orders and users'],
    ['select * from a join b on 1 = 1 join c on 1 = 1 join d on 1 = 1', 'Reads a, b and 2 more'],
    ['with old as (select id from reports) select * from old', 'Reads reports'],
    ['with old as (select id from reports) delete from audit where id in (select id from old)', 'Deletes from audit'],
    ['with old as (select id from reports) update audit set seen = ?', 'Updates audit'],
    ['insert into rates values (:rates) on conflict (id) do update set x = ?', 'Writes to rates'],
    ['delete from app.reports where at < now()', 'Deletes from app.reports'],
    ['select * from jobs for update skip locked', 'Reads jobs'],
    ['select ?', 'Reads Reports DB'],
    ['vacuum', 'Runs SQL on Reports DB'],
  ])('%s', (text, words) => expect(stepAction(sql(text), nameOf)).toBe(words))

  it('reads method names and query builders', () => {
    expect(stepAction(code('findByStatus', 'orders.findByStatus(status)'), nameOf)).toBe('Reads Reports DB')
    expect(stepAction(code('exec', 'session.exec(delete(Item).where(Item.old))'), nameOf)).toBe('Deletes from Item')
    expect(stepAction(code('execute', 'db.execute(sa_delete(Log).where(Log.old))'), nameOf)).toBe('Deletes from Log')
    expect(stepAction(code('filter', 'Order.objects.filter(status="…")'), nameOf)).toBe('Reads Order')
    expect(stepAction(code('mystery', 'db.mystery()'), nameOf)).toBe('Uses Reports DB')
  })
  it('names calls and messages', () => {
    expect(stepAction({ from: 'api', to: 'mail', label: 'POST /send' }, nameOf)).toBe('Calls api.mail.io')
    expect(stepAction({ from: 'api', to: 'queue', label: 'publish orders', async: true }, nameOf)).toBe('Sends orders to RabbitMQ')
  })
})

describe('what a job does', () => {
  const job = (steps: AalFlowStep[]): AalFlow => ({ id: 'j', kind: 'schedule', name: 'j', entry: 'clock', steps, gaps: [] })
  it('lists each action once, without the clock or the queue handing over', () => {
    expect(flowActions(job([
      { from: 'clock', to: 'queue', label: 'every hour', async: true },
      { from: 'queue', to: 'worker', label: 'send_digest', async: true },
      { from: 'worker', to: 'mail', label: 'POST /send' },
      { from: 'worker', to: 'mail', label: 'POST /log' },
      sql('select * from reports'),
    ]), nameOf)).toEqual(['Calls api.mail.io', 'Reads reports'])
  })
  it('is empty when nothing is known', () => expect(flowActions(job([{ from: 'clock', to: 'api', label: 'every hour', async: true }]), nameOf)).toEqual([]))
})
