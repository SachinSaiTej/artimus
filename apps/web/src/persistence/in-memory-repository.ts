/**
 * In-memory implementation of the persistence seam. Used by tests and as the
 * reference semantics every other implementation (IndexedDB, future API) must
 * match. All reads/writes clone so internal state is never shared by reference.
 */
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
} from './repository'
import { ARCHITECTURE_PREFIX, PROJECT_PREFIX, VERSION_PREFIX, clone, newId, nowIso } from './ids'

export class InMemoryRepository implements ArtimusRepository {
  private projects = new Map<string, Project>()
  private architectures = new Map<string, Architecture>()
  private versions = new Map<string, ArchitectureVersion>()

  async createProject(input: CreateProjectInput): Promise<Project> {
    const now = nowIso()
    const project: Project = {
      id: newId(PROJECT_PREFIX),
      name: input.name,
      archived: false,
      createdAt: now,
      updatedAt: now,
    }
    this.projects.set(project.id, project)
    return clone(project)
  }

  async getProject(id: string): Promise<Project | null> {
    const project = this.projects.get(id)
    return project ? clone(project) : null
  }

  async listProjects(options?: ListProjectsOptions): Promise<Project[]> {
    const includeArchived = options?.includeArchived ?? false
    return [...this.projects.values()]
      .filter((p) => includeArchived || !p.archived)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map(clone)
  }

  async renameProject(id: string, name: string): Promise<Project> {
    const project = this.requireProject(id)
    project.name = name
    project.updatedAt = nowIso()
    return clone(project)
  }

  async duplicateProject(id: string): Promise<Project> {
    const source = this.requireProject(id)
    const copy = await this.createProject({ name: `${source.name} (copy)` })
    for (const arch of this.architectures.values()) {
      if (arch.projectId !== source.id) continue
      await this.createArchitecture({ projectId: copy.id, name: arch.name, aal: clone(arch.aal) })
    }
    return copy
  }

  async setProjectArchived(id: string, archived: boolean): Promise<Project> {
    const project = this.requireProject(id)
    project.archived = archived
    project.updatedAt = nowIso()
    return clone(project)
  }

  async createArchitecture(input: CreateArchitectureInput): Promise<Architecture> {
    this.requireProject(input.projectId)
    const now = nowIso()
    const id = newId(ARCHITECTURE_PREFIX)
    const aal: AalDocument =
      input.aal ?? createEmptyAalDocument({ id, name: input.name })
    const architecture: Architecture = {
      id,
      projectId: input.projectId,
      name: input.name,
      aal: clone(aal),
      createdAt: now,
      updatedAt: now,
    }
    this.architectures.set(architecture.id, architecture)
    return clone(architecture)
  }

  async getArchitecture(id: string): Promise<Architecture | null> {
    const architecture = this.architectures.get(id)
    return architecture ? clone(architecture) : null
  }

  async listArchitectures(projectId: string): Promise<Architecture[]> {
    return [...this.architectures.values()]
      .filter((a) => a.projectId === projectId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map(clone)
  }

  async saveArchitecture(id: string, aal: AalDocument): Promise<Architecture> {
    const architecture = this.requireArchitecture(id)
    architecture.aal = clone(aal)
    architecture.updatedAt = nowIso()
    return clone(architecture)
  }

  async renameArchitecture(id: string, name: string): Promise<Architecture> {
    const architecture = this.requireArchitecture(id)
    architecture.name = name
    architecture.updatedAt = nowIso()
    return clone(architecture)
  }

  async deleteArchitecture(id: string): Promise<void> {
    this.requireArchitecture(id)
    this.architectures.delete(id)
    for (const [versionId, version] of this.versions) {
      if (version.architectureId === id) this.versions.delete(versionId)
    }
  }

  async createVersion(architectureId: string, label: string): Promise<ArchitectureVersion> {
    const architecture = this.requireArchitecture(architectureId)
    const version: ArchitectureVersion = {
      id: newId(VERSION_PREFIX),
      architectureId,
      label,
      aal: clone(architecture.aal),
      createdAt: nowIso(),
    }
    this.versions.set(version.id, version)
    return clone(version)
  }

  async listVersions(architectureId: string): Promise<ArchitectureVersion[]> {
    return [...this.versions.values()]
      .filter((v) => v.architectureId === architectureId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(clone)
  }

  async restoreVersion(versionId: string): Promise<Architecture> {
    const version = this.versions.get(versionId)
    if (!version) throw new NotFoundError('ArchitectureVersion', versionId)
    const architecture = this.requireArchitecture(version.architectureId)
    architecture.aal = clone(version.aal)
    architecture.updatedAt = nowIso()
    return clone(architecture)
  }

  private requireProject(id: string): Project {
    const project = this.projects.get(id)
    if (!project) throw new NotFoundError('Project', id)
    return project
  }

  private requireArchitecture(id: string): Architecture {
    const architecture = this.architectures.get(id)
    if (!architecture) throw new NotFoundError('Architecture', id)
    return architecture
  }
}
