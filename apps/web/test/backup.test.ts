import { describe, expect, it } from 'vitest'
import { InMemoryRepository, backupFileName, planRestore, readBackup, workspaceToAdd, writeBackup, type Workspace } from '@/persistence'

async function filled() {
  const repo = new InMemoryRepository()
  const shop = await repo.createProject({ name: 'Shop' })
  const order = await repo.createArchitecture({ projectId: shop.id, name: 'Order' })
  await repo.createVersion(order.id, 'v1')
  await repo.saveSimulationRun(order.id, {
    label: 'down',
    config: { entryComponentId: 'svc', arrivalRatePerSec: 10, faults: [{ kind: 'capacity_degradation', targetId: 'svc', remainingFraction: 0.5, startSeconds: 3 }] },
    summary: { entryComponentId: 'svc', entryRateRps: 10, throughputRps: 5, endToEndLatencyMs: null, saturated: true, bottleneckIds: ['svc'] },
  })
  await repo.saveProjectView(shop.id, { positions: { [`service:${order.id}`]: { x: 1, y: 2 } }, hidden: [order.id] })
  return { repo, shop, order }
}

const read = (text: string): Workspace => {
  const result = readBackup(text)
  if (!result.ok) throw new Error(result.error)
  return result.backup.workspace
}

describe('backup file', () => {
  it('gives back exactly what was stored', async () => {
    const { repo } = await filled()
    const workspace = await repo.readWorkspace()
    expect(read(writeBackup(workspace))).toEqual(workspace)
  })

  it('leaves out snapshots whose design is gone, so the file stays readable', async () => {
    const { repo } = await filled()
    const workspace = await repo.readWorkspace()
    const text = writeBackup({ ...workspace, versions: [...workspace.versions, { ...workspace.versions[0]!, id: 'ver_x', architectureId: 'gone' }] })
    expect(read(text)).toEqual(workspace)
  })

  it('keeps a design that has mistakes in its content', async () => {
    const { repo, order } = await filled()
    const connection = { id: 'k', from: 'nowhere', to: 'nothing', type: 'synchronous' as const, config: {}, metadata: {} }
    await repo.saveArchitecture(order.id, { ...order.aal, connections: [connection] })
    expect(read(writeBackup(await repo.readWorkspace())).architectures[0]!.aal.connections).toEqual([connection])
  })

  it('explains what is wrong with a file', async () => {
    const { repo } = await filled()
    const text = writeBackup(await repo.readWorkspace())
    const change = (edit: (json: ReturnType<typeof JSON.parse>) => void) => {
      const json = JSON.parse(text)
      edit(json)
      const result = readBackup(JSON.stringify(json))
      return result.ok ? 'ok' : result.error
    }
    expect(readBackup(text.slice(0, -20))).toMatchObject({ ok: false, error: expect.stringContaining('not valid JSON') })
    expect(readBackup('{"aalVersion":"1.2"}')).toMatchObject({ ok: false, error: expect.stringContaining('Import JSON') })
    expect(change((j) => (j.version = 2))).toContain('newer version')
    expect(change((j) => (j.architectures[0].aal.components = 'x'))).toContain('architectures.0.aal.components')
    expect(change((j) => (j.architectures[0].aal.aalVersion = '9.0'))).toContain('unsupported AAL version')
    expect(change((j) => (j.architectures[0].projectId = 'x'))).toContain('belongs to no project')
    expect(change((j) => (j.versions[0].architectureId = 'x'))).toContain('belongs to no design')
    expect(change((j) => j.projects.push(j.projects[0]))).toContain('same id twice')
  })

  it('names the file after the local day', () => {
    expect(backupFileName(new Date(2026, 0, 5, 23, 59))).toBe('artimus-backup-2026-01-05.json')
  })
})

describe('restore', () => {
  it('brings back what is missing and skips what is the same', async () => {
    const { repo, shop } = await filled()
    const extra = await repo.createProject({ name: 'Extra' })
    const backup = read(writeBackup(await repo.readWorkspace()))

    const here = new InMemoryRepository()
    await here.addToWorkspace({ ...backup, projects: backup.projects.filter((p) => p.id === shop.id) })
    const plan = planRestore(await here.readWorkspace(), backup)
    expect([plan.missing, plan.same, plan.different].map((l) => l.map((p) => p.name))).toEqual([['Extra'], ['Shop'], []])
    await here.addToWorkspace(workspaceToAdd(backup, plan, true))
    expect(await here.readWorkspace()).toEqual(backup)
    expect(await here.getProject(extra.id)).not.toBeNull()
  })

  it('adds a changed project as a copy and leaves the current one alone', async () => {
    const { repo, shop, order } = await filled()
    const backup = read(writeBackup(await repo.readWorkspace()))
    await repo.deleteArchitecture(order.id)
    const before = await repo.getProject(shop.id)

    const plan = planRestore(await repo.readWorkspace(), backup)
    expect(plan.different.map((p) => p.id)).toEqual([shop.id])
    expect(workspaceToAdd(backup, plan, false).projects).toEqual([])
    await repo.addToWorkspace(workspaceToAdd(backup, plan, true))

    expect(await repo.getProject(shop.id)).toEqual(before)
    const copy = (await repo.listProjects()).find((p) => p.name === 'Shop (from backup)')!
    const design = (await repo.listArchitectures(copy.id))[0]!
    expect(design.id).not.toBe(order.id)
    expect(copy.view).toEqual({ positions: { [`service:${design.id}`]: { x: 1, y: 2 } }, hidden: [design.id] })
    expect(await repo.listVersions(design.id)).toHaveLength(1)
    expect(await repo.listSimulationRuns(design.id)).toHaveLength(1)
  })

  it('notices a changed arrangement, and a design id that is taken elsewhere', async () => {
    const { repo, shop } = await filled()
    const workspace = await repo.readWorkspace()
    const backup = read(writeBackup(workspace))
    await repo.saveProjectView(shop.id, { hidden: [] })
    expect(planRestore(await repo.readWorkspace(), backup).different).toHaveLength(1)

    const moved: Workspace = { ...backup, projects: [{ ...backup.projects[0]!, id: 'proj_other' }], architectures: backup.architectures.map((a) => ({ ...a, projectId: 'proj_other' })) }
    expect(planRestore(workspace, moved).different.map((p) => p.id)).toEqual(['proj_other'])
  })
})
