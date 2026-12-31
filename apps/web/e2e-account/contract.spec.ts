/** AccountRepository against the real server: the same contract that the stores in the browser keep. */
import { expect, test } from '@playwright/test'
import { createEmptyAalDocument } from '@artimus/aal-spec'
import { AccountError, AccountRepository } from '../src/persistence/account-repository'
import { ChangedElsewhereError, NotFoundError } from '../src/persistence/repository'
import { signInByHand } from './helpers'

const doc = (name: string) => createEmptyAalDocument({ id: 's', name })

test('designs, snapshots, and runs', async ({ baseURL }) => {
  const { repo } = await signInByHand(baseURL!)
  const project = await repo.createProject({ name: 'Shop' })
  expect(project).not.toHaveProperty('view')
  const design = await repo.createArchitecture({ projectId: project.id, name: 'A' })
  expect(design).toMatchObject({ revision: 1, aal: { system: { name: 'A' } } })

  const version = await repo.createVersion(design.id, 'v1')
  const saved = await repo.saveArchitecture(design.id, doc('B'), 1)
  expect(saved.revision).toBe(2)
  expect((await repo.restoreVersion(version.id, 2)).aal.system.name).toBe('A')
  const run = await repo.saveSimulationRun(design.id, { label: 'r', config: { entryComponentId: 'x', arrivalRatePerSec: 1, faults: [] }, summary: { entryComponentId: 'x', entryRateRps: 1, throughputRps: 1, endToEndLatencyMs: null, saturated: false, bottleneckIds: [] } })
  expect(await repo.listSimulationRuns(design.id)).toEqual([run])
  await repo.deleteSimulationRun(run.id)
  await repo.saveProjectView(project.id, { hidden: [design.id] })

  const copy = await repo.duplicateProject(project.id)
  const inCopy = await repo.listArchitectures(copy.id)
  expect(copy.name).toBe('Shop (copy)')
  expect((await repo.getProject(copy.id))!.view).toEqual({ hidden: [inCopy[0]!.id] })

  await repo.setProjectArchived(copy.id, true)
  expect((await repo.listProjects()).map((p) => p.id)).toEqual([project.id])
  expect(await repo.listProjects({ includeArchived: true })).toHaveLength(2)
  await repo.deleteProject(copy.id)
  await repo.deleteArchitecture(design.id)
  expect(await repo.getArchitecture(design.id)).toBeNull()
  await expect(repo.renameProject('nope', 'x')).rejects.toBeInstanceOf(NotFoundError)
})

test('a save on top of a newer one is refused, unless it is the same one again', async ({ baseURL }) => {
  const { repo } = await signInByHand(baseURL!)
  const project = await repo.createProject({ name: 'P' })
  const design = await repo.createArchitecture({ projectId: project.id, name: 'A' })
  await repo.saveArchitecture(design.id, doc('first'), 1)
  const refused = await repo.saveArchitecture(design.id, doc('second'), 1).catch((e: unknown) => e)
  expect(refused).toBeInstanceOf(ChangedElsewhereError)
  expect((refused as ChangedElsewhereError).latest).toMatchObject({ revision: 2, aal: { system: { name: 'first' } } })
  // The answer to the first save was lost, and the same is sent again.
  expect((await repo.saveArchitecture(design.id, doc('first'), 1)).revision).toBe(2)
})

test('problems come with a reason in plain words', async ({ baseURL }) => {
  const { cookie } = await signInByHand(baseURL!)
  const send = (to: string) => (path: string, init: RequestInit) => fetch(to + path, { ...init, headers: { ...init.headers, cookie } })
  await expect(new AccountRepository('someone-else', send(baseURL!)).listProjects()).rejects.toThrow('You are not signed in any more')
  const nowhere = new AccountRepository('x', send('http://127.0.0.1:1'))
  await expect(nowhere.listProjects()).rejects.toBeInstanceOf(AccountError)
  await expect(nowhere.getArchitecture('a')).rejects.toThrow('cannot be reached')
})
