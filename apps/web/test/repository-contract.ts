/**
 * One behavioural contract, run against every ArtimusRepository implementation
 * (in-memory + IndexedDB). If an implementation diverges, these fail — which is
 * the point of the seam: callers can rely on identical semantics.
 */
import { describe, expect, it } from 'vitest'
import { createEmptyAalDocument, type AalDocument } from '@artimus/aal-spec'
import { NotFoundError, type ArtimusRepository } from '@/persistence'

type Factory = () => ArtimusRepository | Promise<ArtimusRepository>

function sampleAal(name: string, componentIds: string[] = ['svc']): AalDocument {
  const doc = createEmptyAalDocument({ id: 'sys', name })
  for (const id of componentIds) {
    doc.components.push({
      id,
      type: 'service',
      name: id,
      position: { x: 0, y: 0 },
      config: {},
      metadata: {},
    })
  }
  return doc
}

export function repositoryContract(label: string, makeRepo: Factory): void {
  describe(label, () => {
    it('creates and lists projects, hiding archived by default', async () => {
      const repo = await makeRepo()
      const alpha = await repo.createProject({ name: 'Alpha' })
      await repo.createProject({ name: 'Beta' })

      expect(await repo.listProjects()).toHaveLength(2)
      await repo.setProjectArchived(alpha.id, true)
      expect((await repo.listProjects()).map((p) => p.name)).toEqual(['Beta'])
      expect(await repo.listProjects({ includeArchived: true })).toHaveLength(2)
    })

    it('renames a project', async () => {
      const repo = await makeRepo()
      const project = await repo.createProject({ name: 'Old' })
      const renamed = await repo.renameProject(project.id, 'New')
      expect(renamed.name).toBe('New')
      expect((await repo.getProject(project.id))?.name).toBe('New')
    })

    it('creates an architecture with a valid empty AAL document by default', async () => {
      const repo = await makeRepo()
      const project = await repo.createProject({ name: 'P' })
      const arch = await repo.createArchitecture({ projectId: project.id, name: 'A1' })
      expect(arch.aal.aalVersion).toBe('1.5')
      expect(arch.aal.system.name).toBe('A1')
      expect(arch.aal.components).toEqual([])
    })

    it('saves and reopens an architecture without data loss', async () => {
      const repo = await makeRepo()
      const project = await repo.createProject({ name: 'P' })
      const arch = await repo.createArchitecture({ projectId: project.id, name: 'A1' })
      await repo.saveArchitecture(arch.id, sampleAal('A1', ['svc', 'db']), arch.revision)

      const reopened = await repo.getArchitecture(arch.id)
      expect(reopened?.aal.components.map((c) => c.id)).toEqual(['svc', 'db'])
    })

    it('does not leak internal state through returned references', async () => {
      const repo = await makeRepo()
      const project = await repo.createProject({ name: 'P' })
      const arch = await repo.createArchitecture({ projectId: project.id, name: 'A1', aal: sampleAal('A1') })

      const first = await repo.getArchitecture(arch.id)
      first!.aal.components.push({
        id: 'injected',
        type: 'cache',
        name: 'x',
        position: { x: 0, y: 0 },
        config: {},
        metadata: {},
      })

      const second = await repo.getArchitecture(arch.id)
      expect(second?.aal.components).toHaveLength(1)
    })

    it('snapshots and restores without mutating the snapshot', async () => {
      const repo = await makeRepo()
      const project = await repo.createProject({ name: 'P' })
      const arch = await repo.createArchitecture({ projectId: project.id, name: 'A1', aal: sampleAal('A1') })

      const version = await repo.createVersion(arch.id, 'v1')
      const changed = await repo.saveArchitecture(arch.id, sampleAal('A1', ['svc', 'db']), arch.revision)
      expect((await repo.getArchitecture(arch.id))?.aal.components).toHaveLength(2)

      const restored = await repo.restoreVersion(version.id, changed.revision)
      expect(restored.aal.components).toHaveLength(1)

      // The snapshot itself is untouched by the restore.
      const versions = await repo.listVersions(arch.id)
      expect(versions).toHaveLength(1)
      expect(versions[0]?.aal.components).toHaveLength(1)
    })

    it('deletes an architecture and its versions', async () => {
      const repo = await makeRepo()
      const project = await repo.createProject({ name: 'P' })
      const arch = await repo.createArchitecture({ projectId: project.id, name: 'A1' })
      await repo.createVersion(arch.id, 'v1')

      await repo.deleteArchitecture(arch.id)
      expect(await repo.getArchitecture(arch.id)).toBeNull()
      expect(await repo.listVersions(arch.id)).toHaveLength(0)
    })

    it('records, lists, deletes, and clears simulation runs (newest first)', async () => {
      const repo = await makeRepo()
      const project = await repo.createProject({ name: 'P' })
      const arch = await repo.createArchitecture({ projectId: project.id, name: 'A1' })

      const run = await repo.saveSimulationRun(arch.id, {
        label: 'baseline',
        config: { entryComponentId: 'svc', arrivalRatePerSec: 1000, faults: [] },
        summary: {
          entryComponentId: 'svc',
          entryRateRps: 1000,
          throughputRps: 1000,
          endToEndLatencyMs: 20,
          saturated: false,
          bottleneckIds: [],
        },
      })
      await repo.saveSimulationRun(arch.id, {
        label: 'stress',
        config: {
          entryComponentId: 'svc',
          arrivalRatePerSec: 8000,
          faults: [{ kind: 'component_outage', targetId: 'svc' }],
        },
        summary: {
          entryComponentId: 'svc',
          entryRateRps: 8000,
          throughputRps: 2000,
          endToEndLatencyMs: null,
          saturated: true,
          bottleneckIds: ['svc'],
        },
      })

      const runs = await repo.listSimulationRuns(arch.id)
      expect(runs.map((r) => r.label).sort()).toEqual(['baseline', 'stress'])
      expect(runs.find((r) => r.label === 'stress')?.config.faults).toHaveLength(1)
      expect(runs.find((r) => r.label === 'stress')?.summary.saturated).toBe(true)

      await repo.deleteSimulationRun(run.id)
      expect(await repo.listSimulationRuns(arch.id)).toHaveLength(1)

      await repo.clearSimulationRuns(arch.id)
      expect(await repo.listSimulationRuns(arch.id)).toHaveLength(0)
    })

    it('deletes an architecture and its simulation runs', async () => {
      const repo = await makeRepo()
      const project = await repo.createProject({ name: 'P' })
      const arch = await repo.createArchitecture({ projectId: project.id, name: 'A1' })
      await repo.saveSimulationRun(arch.id, {
        label: 'r1',
        config: { entryComponentId: 'svc', arrivalRatePerSec: 100, faults: [] },
        summary: {
          entryComponentId: 'svc',
          entryRateRps: 100,
          throughputRps: 100,
          endToEndLatencyMs: 5,
          saturated: false,
          bottleneckIds: [],
        },
      })

      await repo.deleteArchitecture(arch.id)
      expect(await repo.listSimulationRuns(arch.id)).toHaveLength(0)
    })

    it('deletes a project with everything in it, and nothing else', async () => {
      const repo = await makeRepo()
      const gone = await repo.createProject({ name: 'Gone' })
      const kept = await repo.createProject({ name: 'Kept' })
      const inGone = await repo.createArchitecture({ projectId: gone.id, name: 'A' })
      const inKept = await repo.createArchitecture({ projectId: kept.id, name: 'B' })
      await repo.createVersion(inGone.id, 'v1')
      await repo.createVersion(inKept.id, 'v1')
      await repo.deleteProject(gone.id)
      const left = await repo.readWorkspace()
      expect(left.projects.map((p) => p.id)).toEqual([kept.id])
      expect(left.architectures.map((x) => x.id)).toEqual([inKept.id])
      expect(left.versions.map((v) => v.architectureId)).toEqual([inKept.id])
      await expect(repo.deleteProject(gone.id)).rejects.toBeInstanceOf(NotFoundError)
    })

    it('duplicates a project with its architectures', async () => {
      const repo = await makeRepo()
      const project = await repo.createProject({ name: 'Source' })
      await repo.createArchitecture({ projectId: project.id, name: 'A1', aal: sampleAal('A1') })
      await repo.createArchitecture({ projectId: project.id, name: 'A2' })

      const copy = await repo.duplicateProject(project.id)
      expect(copy.name).toBe('Source (copy)')
      expect(copy.id).not.toBe(project.id)

      const copied = await repo.listArchitectures(copy.id)
      expect(copied.map((a) => a.name).sort()).toEqual(['A1', 'A2'])
      // Copied architectures have fresh ids.
      const originalIds = (await repo.listArchitectures(project.id)).map((a) => a.id)
      expect(copied.every((a) => !originalIds.includes(a.id))).toBe(true)
    })

    it('stores the project view without counting it as an edit, and points a copy at its own services', async () => {
      const repo = await makeRepo()
      const project = await repo.createProject({ name: 'Shop' })
      const a = await repo.createArchitecture({ projectId: project.id, name: 'A' })
      const view = {
        positions: { [`service:${a.id}`]: { x: 1, y: 2 }, 'topic:order.placed': { x: 3, y: 4 } },
        links: { 'service:billing': a.id, [`api:${a.id}:GET /x`]: a.id },
        hidden: [a.id],
        neighbours: true,
      }
      await repo.saveProjectView(project.id, view)
      const saved = (await repo.getProject(project.id))!
      expect(saved.view).toEqual(view)
      expect(saved.updatedAt).toBe(project.updatedAt)

      const copy = await repo.duplicateProject(project.id)
      const b = (await repo.listArchitectures(copy.id))[0]!
      expect((await repo.getProject(copy.id))!.view).toEqual({
        positions: { [`service:${b.id}`]: { x: 1, y: 2 }, 'topic:order.placed': { x: 3, y: 4 } },
        links: { 'service:billing': b.id, [`api:${b.id}:GET /x`]: b.id },
        hidden: [b.id],
        neighbours: true,
      })
      await expect(repo.saveProjectView('nope', {})).rejects.toBeInstanceOf(NotFoundError)
    })

    it('reads everything and adds it to another store unchanged', async () => {
      const source = await makeRepo()
      const project = await source.createProject({ name: 'P' })
      const arch = await source.createArchitecture({ projectId: project.id, name: 'A1', aal: sampleAal('A1') })
      await source.createVersion(arch.id, 'v1')
      await source.saveSimulationRun(arch.id, {
        label: 'r1',
        config: { entryComponentId: 'svc', arrivalRatePerSec: 100, faults: [] },
        summary: { entryComponentId: 'svc', entryRateRps: 100, throughputRps: 100, endToEndLatencyMs: 5, saturated: false, bottleneckIds: [] },
      })
      await source.setProjectArchived(project.id, true)

      const workspace = await source.readWorkspace()
      const target = await makeRepo()
      const own = await target.createProject({ name: 'Own' })
      await target.addToWorkspace(workspace)

      expect(await target.getProject(project.id)).toEqual(workspace.projects[0])
      expect(await target.listArchitectures(project.id)).toEqual(workspace.architectures)
      expect(await target.listVersions(arch.id)).toEqual(workspace.versions)
      expect(await target.listSimulationRuns(arch.id)).toEqual(workspace.simulationRuns)
      expect(await target.getProject(own.id)).toEqual(own)
    })

    it('adds nothing when one id is taken', async () => {
      const repo = await makeRepo()
      const project = await repo.createProject({ name: 'P' })
      const arch = await repo.createArchitecture({ projectId: project.id, name: 'A1' })
      const before = await repo.readWorkspace()
      await expect(
        repo.addToWorkspace({ projects: [{ ...project, id: 'proj_new' }], architectures: [{ ...arch, name: 'Changed' }], versions: [], simulationRuns: [] }),
      ).rejects.toThrow()
      expect(await repo.readWorkspace()).toEqual(before)
    })

    it('returns null for a missing architecture and throws for missing writes', async () => {
      const repo = await makeRepo()
      expect(await repo.getArchitecture('nope')).toBeNull()
      await expect(repo.saveArchitecture('nope', sampleAal('x'), 1)).rejects.toBeInstanceOf(NotFoundError)
      await expect(repo.renameProject('nope', 'x')).rejects.toBeInstanceOf(NotFoundError)
      await expect(repo.restoreVersion('nope', 1)).rejects.toBeInstanceOf(NotFoundError)
    })
  })
}
