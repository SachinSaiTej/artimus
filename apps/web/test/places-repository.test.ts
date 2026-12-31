import { describe, expect, it, vi } from 'vitest'
import { InMemoryRepository, PlacesRepository, planRestore, readBackup, workspaceToAdd, writeBackup } from '@/persistence'
import { repositoryContract } from './repository-contract'

const signedOut = () => {
  const repo = new PlacesRepository(new InMemoryRepository())
  repo.setAccount(null)
  return repo
}
const signedIn = () => {
  const [browser, account] = [new InMemoryRepository(), new InMemoryRepository()]
  const problem = vi.fn()
  const repo = new PlacesRepository(browser, problem)
  repo.setAccount(account)
  return { repo, browser, account, problem }
}

/** `place` is what this repository adds, and the contract knows nothing of it. */
function withoutPlace(repo: PlacesRepository): PlacesRepository {
  const strip = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(strip)
    if (!value || typeof value !== 'object') return value
    const { place: _, ...rest } = value as Record<string, unknown>
    return 'projects' in rest ? { ...rest, projects: strip(rest.projects) } : rest
  }
  return new Proxy(repo, {
    get: (target, key) => {
      const member = Reflect.get(target, key, target) as unknown
      return typeof member === 'function' ? async (...args: unknown[]) => strip(await (member as (...a: unknown[]) => unknown).apply(target, args)) : member
    },
  })
}
repositoryContract('PlacesRepository, signed out', () => withoutPlace(signedOut()))
repositoryContract('PlacesRepository, signed in', () => withoutPlace(signedIn().repo))

describe('two places', () => {
  it('puts nothing in the account unless told to', async () => {
    const { repo, account } = signedIn()
    const project = await repo.createProject({ name: 'Mine' })
    const design = await repo.createArchitecture({ projectId: project.id, name: 'A' })
    await repo.saveArchitecture(design.id, design.aal)
    await repo.createVersion(design.id, 'v1')
    await repo.duplicateProject(project.id)
    expect(project.place).toBe('browser')
    expect(await account.readWorkspace()).toEqual({ projects: [], architectures: [], versions: [], simulationRuns: [] })
  })

  it('keeps everything in a project of the account there, also when it is opened by its address', async () => {
    const { repo, browser, account } = signedIn()
    const project = await repo.createProject({ name: 'Theirs', place: 'account' })
    const design = await repo.createArchitecture({ projectId: project.id, name: 'A' })

    const later = new PlacesRepository(browser)
    const opened = later.getArchitecture(design.id) // before it is known who is signed in
    later.setAccount(account)
    expect((await opened)?.id).toBe(design.id)
    const version = await later.createVersion(design.id, 'v1')
    await later.restoreVersion(version.id)
    expect((await later.listArchitectures(project.id)).map((a) => a.id)).toEqual([design.id])
    expect((await account.readWorkspace()).versions).toHaveLength(1)
    expect((await browser.readWorkspace()).projects).toEqual([])
  })

  it('copies under new ids and leaves the original alone', async () => {
    const { repo, browser, account } = signedIn()
    const project = await repo.createProject({ name: 'Shop' })
    const design = await repo.createArchitecture({ projectId: project.id, name: 'A' })
    await repo.createVersion(design.id, 'v1')
    await repo.saveProjectView(project.id, { hidden: [design.id] })
    await repo.createProject({ name: 'Other' })
    const before = await browser.readWorkspace()

    const [copy] = await repo.copyProjects([project.id], 'account')
    const there = await account.readWorkspace()
    expect(copy).toMatchObject({ name: 'Shop', place: 'account' })
    expect(there.projects.map((p) => p.name)).toEqual(['Shop'])
    expect(there.projects[0]!.id).not.toBe(project.id)
    expect(there.projects[0]!.view).toEqual({ hidden: [there.architectures[0]!.id] })
    expect(there.versions).toHaveLength(1)
    expect(await browser.readWorkspace()).toEqual(before)

    await repo.copyProjects([copy!.id], 'browser')
    const ids = (await repo.readWorkspace()).projects.map((p) => p.id)
    expect(new Set(ids).size).toBe(4)
  })

  it('still lists this browser when the account does not answer, and says so', async () => {
    const { repo, account, problem } = signedIn()
    await repo.createProject({ name: 'Here' })
    account.listProjects = () => Promise.reject(new Error('down'))
    account.readWorkspace = () => Promise.reject(new Error('down'))
    expect((await repo.listProjects()).map((p) => p.name)).toEqual(['Here'])
    expect(problem).toHaveBeenLastCalledWith('down')
    // A backup without the account would look complete.
    await expect(repo.readWorkspace()).rejects.toThrow('down')
  })

  it('shows nothing of the account after signing out', async () => {
    const { repo } = signedIn()
    const project = await repo.createProject({ name: 'Theirs', place: 'account' })
    repo.setAccount(null)
    expect(await repo.listProjects()).toEqual([])
    expect(await repo.getProject(project.id)).toBeNull()
  })

  it('restores what was in the account into this browser, under ids of its own', async () => {
    const { repo, browser } = signedIn()
    const here = await repo.createProject({ name: 'Here' })
    const there = await repo.createProject({ name: 'There', place: 'account' })
    await repo.createArchitecture({ projectId: there.id, name: 'A' })
    const file = readBackup(writeBackup(await repo.readWorkspace(), undefined, { account: { name: 'Ada' } }))
    if (!file.ok) throw new Error(file.error)
    // Signed in, both are still there.
    expect(planRestore(await repo.readWorkspace(), file.backup.workspace).same).toHaveLength(2)

    await browser.deleteProject(here.id)
    repo.setAccount(null)
    const plan = planRestore(await repo.readWorkspace(), file.backup.workspace)
    await repo.addToWorkspace(workspaceToAdd(file.backup.workspace, plan, false))
    const restored = await browser.readWorkspace()
    expect(restored.projects.map((p) => p.name).sort()).toEqual(['Here', 'There'])
    expect(restored.projects.find((p) => p.name === 'Here')!.id).toBe(here.id)
    expect(restored.projects.find((p) => p.name === 'There')!.id).not.toBe(there.id)
    expect(restored.architectures).toHaveLength(1)
  })
})
