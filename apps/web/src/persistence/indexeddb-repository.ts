/**
 * IndexedDB implementation of the persistence seam — the local-first default.
 * Same observable semantics as InMemoryRepository (a shared contract test suite
 * runs against both). IndexedDB structured-clones on put/get, so returned objects
 * are already fresh copies.
 */
import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import { createEmptyAalDocument, type AalDocument } from '@artimus/aal-spec'
import {
  type Architecture,
  type ArchitectureVersion,
  type ArtimusRepository,
  type CreateArchitectureInput,
  type CreateProjectInput,
  type ListProjectsOptions,
  NotFoundError,
  type Project,
  type ProjectViewSettings,
  type SaveSimulationRunInput,
  type SimulationRun,
  type Workspace,
} from './repository'
import {
  ARCHITECTURE_PREFIX,
  PROJECT_PREFIX,
  RUN_PREFIX,
  VERSION_PREFIX,
  newId,
  nowIso,
} from './ids'
import { remapView } from './project-view-settings'

interface ArtimusDB extends DBSchema {
  projects: { key: string; value: Project }
  architectures: { key: string; value: Architecture; indexes: { byProject: string } }
  versions: { key: string; value: ArchitectureVersion; indexes: { byArchitecture: string } }
  simulationRuns: { key: string; value: SimulationRun; indexes: { byArchitecture: string } }
}

const DB_VERSION = 2

export class IndexedDbRepository implements ArtimusRepository {
  private dbPromise: Promise<IDBPDatabase<ArtimusDB>>

  constructor(dbName = 'artimus') {
    this.dbPromise = openDB<ArtimusDB>(dbName, DB_VERSION, {
      upgrade(db, oldVersion) {
        if (oldVersion < 1) {
          db.createObjectStore('projects', { keyPath: 'id' })
          const architectures = db.createObjectStore('architectures', { keyPath: 'id' })
          architectures.createIndex('byProject', 'projectId')
          const versions = db.createObjectStore('versions', { keyPath: 'id' })
          versions.createIndex('byArchitecture', 'architectureId')
        }
        if (oldVersion < 2) {
          const runs = db.createObjectStore('simulationRuns', { keyPath: 'id' })
          runs.createIndex('byArchitecture', 'architectureId')
        }
      },
    })
  }

  async createProject(input: CreateProjectInput): Promise<Project> {
    const now = nowIso()
    const project: Project = {
      id: newId(PROJECT_PREFIX),
      name: input.name,
      archived: false,
      createdAt: now,
      updatedAt: now,
    }
    const db = await this.dbPromise
    await db.put('projects', project)
    return project
  }

  async getProject(id: string): Promise<Project | null> {
    const db = await this.dbPromise
    return (await db.get('projects', id)) ?? null
  }

  async listProjects(options?: ListProjectsOptions): Promise<Project[]> {
    const includeArchived = options?.includeArchived ?? false
    const db = await this.dbPromise
    const all = await db.getAll('projects')
    return all
      .filter((p) => includeArchived || !p.archived)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }

  async renameProject(id: string, name: string): Promise<Project> {
    return this.updateProject(id, (p) => {
      p.name = name
    })
  }

  async duplicateProject(id: string): Promise<Project> {
    const source = await this.requireProject(id)
    const copy = await this.createProject({ name: `${source.name} (copy)` })
    const architectures = await this.listArchitectures(source.id)
    const newIds = new Map<string, string>()
    for (const arch of architectures) {
      const created = await this.createArchitecture({ projectId: copy.id, name: arch.name, aal: arch.aal })
      newIds.set(arch.id, created.id)
    }
    return source.view ? this.saveProjectView(copy.id, remapView(source.view, newIds)) : copy
  }

  async setProjectArchived(id: string, archived: boolean): Promise<Project> {
    return this.updateProject(id, (p) => {
      p.archived = archived
    })
  }

  async deleteProject(id: string): Promise<void> {
    await this.requireProject(id)
    const db = await this.dbPromise
    const tx = db.transaction(['projects', 'architectures', 'versions', 'simulationRuns'], 'readwrite')
    for (const architectureId of await tx.objectStore('architectures').index('byProject').getAllKeys(id)) {
      for (const store of ['versions', 'simulationRuns'] as const) {
        for (const key of await tx.objectStore(store).index('byArchitecture').getAllKeys(architectureId)) await tx.objectStore(store).delete(key)
      }
      await tx.objectStore('architectures').delete(architectureId)
    }
    await tx.objectStore('projects').delete(id)
    await tx.done
  }

  async saveProjectView(id: string, view: ProjectViewSettings): Promise<Project> {
    return this.updateProject(id, (p) => {
      p.view = view
    }, false)
  }

  async createArchitecture(input: CreateArchitectureInput): Promise<Architecture> {
    await this.requireProject(input.projectId)
    const now = nowIso()
    const id = newId(ARCHITECTURE_PREFIX)
    const aal: AalDocument = input.aal ?? createEmptyAalDocument({ id, name: input.name })
    const architecture: Architecture = {
      id,
      projectId: input.projectId,
      name: input.name,
      aal,
      createdAt: now,
      updatedAt: now,
    }
    const db = await this.dbPromise
    await db.put('architectures', architecture)
    return architecture
  }

  async getArchitecture(id: string): Promise<Architecture | null> {
    const db = await this.dbPromise
    return (await db.get('architectures', id)) ?? null
  }

  async listArchitectures(projectId: string): Promise<Architecture[]> {
    const db = await this.dbPromise
    const all = await db.getAllFromIndex('architectures', 'byProject', projectId)
    return all.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }

  async saveArchitecture(id: string, aal: AalDocument): Promise<Architecture> {
    return this.updateArchitecture(id, (a) => {
      a.aal = aal
    })
  }

  async renameArchitecture(id: string, name: string): Promise<Architecture> {
    return this.updateArchitecture(id, (a) => {
      a.name = name
    })
  }

  async deleteArchitecture(id: string): Promise<void> {
    await this.requireArchitecture(id)
    const db = await this.dbPromise
    const versionIds = await db.getAllKeysFromIndex('versions', 'byArchitecture', id)
    const runIds = await db.getAllKeysFromIndex('simulationRuns', 'byArchitecture', id)
    const tx = db.transaction(['architectures', 'versions', 'simulationRuns'], 'readwrite')
    await tx.objectStore('architectures').delete(id)
    const versionStore = tx.objectStore('versions')
    for (const versionId of versionIds) await versionStore.delete(versionId)
    const runStore = tx.objectStore('simulationRuns')
    for (const runId of runIds) await runStore.delete(runId)
    await tx.done
  }

  async createVersion(architectureId: string, label: string): Promise<ArchitectureVersion> {
    const architecture = await this.requireArchitecture(architectureId)
    const version: ArchitectureVersion = {
      id: newId(VERSION_PREFIX),
      architectureId,
      label,
      aal: architecture.aal,
      createdAt: nowIso(),
    }
    const db = await this.dbPromise
    await db.put('versions', version)
    return version
  }

  async listVersions(architectureId: string): Promise<ArchitectureVersion[]> {
    const db = await this.dbPromise
    const all = await db.getAllFromIndex('versions', 'byArchitecture', architectureId)
    return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }

  async restoreVersion(versionId: string): Promise<Architecture> {
    const db = await this.dbPromise
    const version = await db.get('versions', versionId)
    if (!version) throw new NotFoundError('ArchitectureVersion', versionId)
    return this.updateArchitecture(version.architectureId, (a) => {
      a.aal = version.aal
    })
  }

  async saveSimulationRun(
    architectureId: string,
    input: SaveSimulationRunInput,
  ): Promise<SimulationRun> {
    await this.requireArchitecture(architectureId)
    const run: SimulationRun = {
      id: newId(RUN_PREFIX),
      architectureId,
      label: input.label,
      config: input.config,
      summary: input.summary,
      createdAt: nowIso(),
    }
    const db = await this.dbPromise
    await db.put('simulationRuns', run)
    return run
  }

  async listSimulationRuns(architectureId: string): Promise<SimulationRun[]> {
    const db = await this.dbPromise
    const all = await db.getAllFromIndex('simulationRuns', 'byArchitecture', architectureId)
    return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }

  async deleteSimulationRun(runId: string): Promise<void> {
    const db = await this.dbPromise
    await db.delete('simulationRuns', runId)
  }

  async clearSimulationRuns(architectureId: string): Promise<void> {
    const db = await this.dbPromise
    const runIds = await db.getAllKeysFromIndex('simulationRuns', 'byArchitecture', architectureId)
    const tx = db.transaction('simulationRuns', 'readwrite')
    for (const runId of runIds) await tx.store.delete(runId)
    await tx.done
  }

  async readWorkspace(): Promise<Workspace> {
    const db = await this.dbPromise
    // One transaction, so an edit in another tab cannot land halfway through.
    const tx = db.transaction(['projects', 'architectures', 'versions', 'simulationRuns'])
    const [projects, architectures, versions, simulationRuns] = await Promise.all([
      tx.objectStore('projects').getAll(),
      tx.objectStore('architectures').getAll(),
      tx.objectStore('versions').getAll(),
      tx.objectStore('simulationRuns').getAll(),
    ])
    return { projects, architectures, versions, simulationRuns }
  }

  async addToWorkspace(workspace: Workspace): Promise<void> {
    const db = await this.dbPromise
    const tx = db.transaction(['projects', 'architectures', 'versions', 'simulationRuns'], 'readwrite')
    // `add` fails on a taken id, which rolls back the whole transaction.
    await Promise.all([
      ...workspace.projects.map((p) => tx.objectStore('projects').add(p)),
      ...workspace.architectures.map((a) => tx.objectStore('architectures').add(a)),
      ...workspace.versions.map((v) => tx.objectStore('versions').add(v)),
      ...workspace.simulationRuns.map((r) => tx.objectStore('simulationRuns').add(r)),
      tx.done,
    ])
  }

  private async updateProject(id: string, mutate: (p: Project) => void, isEdit = true): Promise<Project> {
    const db = await this.dbPromise
    const tx = db.transaction('projects', 'readwrite')
    const project = await tx.store.get(id)
    if (!project) throw new NotFoundError('Project', id)
    mutate(project)
    if (isEdit) project.updatedAt = nowIso()
    await tx.store.put(project)
    await tx.done
    return project
  }

  private async updateArchitecture(
    id: string,
    mutate: (a: Architecture) => void,
  ): Promise<Architecture> {
    const db = await this.dbPromise
    const tx = db.transaction('architectures', 'readwrite')
    const architecture = await tx.store.get(id)
    if (!architecture) throw new NotFoundError('Architecture', id)
    mutate(architecture)
    architecture.updatedAt = nowIso()
    await tx.store.put(architecture)
    await tx.done
    return architecture
  }

  private async requireProject(id: string): Promise<Project> {
    const project = await this.getProject(id)
    if (!project) throw new NotFoundError('Project', id)
    return project
  }

  private async requireArchitecture(id: string): Promise<Architecture> {
    const architecture = await this.getArchitecture(id)
    if (!architecture) throw new NotFoundError('Architecture', id)
    return architecture
  }
}
