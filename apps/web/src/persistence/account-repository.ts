/** Designs kept in the account, by the server in services/api. */
import { createEmptyAalDocument, type AalDocument } from '@artimus/aal-spec'
import {
  ChangedElsewhereError,
  NotFoundError,
  type Architecture,
  type ArchitectureVersion,
  type ArtimusRepository,
  type CreateArchitectureInput,
  type CreateProjectInput,
  type ListProjectsOptions,
  type Project,
  type ProjectViewSettings,
  type SaveSimulationRunInput,
  type SimulationRun,
  type Workspace,
} from './repository'
import { ARCHITECTURE_PREFIX, PROJECT_PREFIX, RUN_PREFIX, VERSION_PREFIX, newId } from './ids'
import { asCopies } from './backup'

/** Large designs on a slow connection still have to get through. */
const TIMEOUT_MS = 60_000

/** The reason, in words for the user. */
export class AccountError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AccountError'
  }
}

const MESSAGES: Record<string, string> = {
  not_signed_in: 'You are not signed in any more. Sign in again on the projects page; another tab will do.',
  too_large: 'This is too much for one go.',
  id_taken: 'The account already has it.',
  invalid_request: 'The server did not accept it.',
}

type Fetch = (path: string, init: RequestInit) => Promise<Response>
type Answer<T> = { ok: true; body: T } | { ok: false; status: number; code: string }

const path = (...parts: string[]) => `/api/${parts.map(encodeURIComponent).join('/')}`
/** The server says null where the browser leaves it out. */
const project = ({ view, ...rest }: Project & { view?: ProjectViewSettings | null }): Project => (view ? { ...rest, view } : rest)

export class AccountRepository implements ArtimusRepository {
  private readonly userId: string
  private readonly fetch: Fetch
  private viewSaves: Promise<unknown> = Promise.resolve()

  constructor(userId: string, send: Fetch = (url, init) => fetch(url, init)) {
    this.userId = userId
    this.fetch = send
  }

  async createProject({ name }: CreateProjectInput): Promise<Project> {
    return project(await this.send('POST', path('projects'), { id: newId(PROJECT_PREFIX), name }))
  }

  async getProject(id: string): Promise<Project | null> {
    const found = await this.find<Project>(path('projects', id))
    return found && project(found)
  }

  async listProjects(options?: ListProjectsOptions): Promise<Project[]> {
    return (await this.send<Project[]>('GET', `${path('projects')}?includeArchived=${options?.includeArchived ?? false}`)).map(project)
  }

  async renameProject(id: string, name: string): Promise<Project> {
    return project(await this.send('PATCH', path('projects', id), { name }))
  }

  async duplicateProject(id: string): Promise<Project> {
    const source = await this.getProject(id)
    if (!source) throw new NotFoundError('Project', id)
    const now = new Date().toISOString()
    const fresh = <T extends object>(item: T) => ({ ...item, createdAt: now, updatedAt: now })
    const copy = asCopies(
      { projects: [{ ...fresh(source), archived: false }], architectures: (await this.listArchitectures(id)).map(fresh), versions: [], simulationRuns: [] },
      (name) => `${name} (copy)`,
    )
    await this.addToWorkspace(copy)
    return copy.projects[0]!
  }

  async setProjectArchived(id: string, archived: boolean): Promise<Project> {
    return project(await this.send('PATCH', path('projects', id), { archived }))
  }

  async deleteProject(id: string): Promise<void> {
    await this.send('DELETE', path('projects', id))
  }

  /** One after the other: two arrangements on their way at once could arrive in the wrong order. */
  saveProjectView(id: string, view: ProjectViewSettings): Promise<Project> {
    const save = this.viewSaves.then(async () => project(await this.send('PUT', path('projects', id, 'view'), { view })))
    this.viewSaves = save.catch(() => {})
    return save
  }

  createArchitecture({ projectId, name, aal }: CreateArchitectureInput): Promise<Architecture> {
    const id = newId(ARCHITECTURE_PREFIX)
    return this.send('POST', path('architectures'), { id, projectId, name, aal: aal ?? createEmptyAalDocument({ id, name }) })
  }

  getArchitecture(id: string): Promise<Architecture | null> {
    return this.find(path('architectures', id))
  }

  listArchitectures(projectId: string): Promise<Architecture[]> {
    return this.send('GET', path('projects', projectId, 'architectures'))
  }

  async saveArchitecture(id: string, aal: AalDocument, baseRevision?: number): Promise<Architecture> {
    if (baseRevision === undefined) throw new Error('a save into the account has to say what it started from')
    const answer = await this.ask<Architecture>('PUT', path('architectures', id, 'document'), { aal, baseRevision })
    if (answer.ok) return answer.body
    if (answer.code !== 'changed_elsewhere') throw this.error(answer, id)
    const latest = await this.latest(id)
    // An earlier try got through, and only its answer was lost.
    if (JSON.stringify(latest.aal) === JSON.stringify(aal)) return latest
    throw new ChangedElsewhereError(latest)
  }

  renameArchitecture(id: string, name: string): Promise<Architecture> {
    return this.send('PATCH', path('architectures', id), { name })
  }

  async deleteArchitecture(id: string): Promise<void> {
    await this.send('DELETE', path('architectures', id))
  }

  createVersion(architectureId: string, label: string): Promise<ArchitectureVersion> {
    return this.send('POST', path('architectures', architectureId, 'versions'), { id: newId(VERSION_PREFIX), label })
  }

  listVersions(architectureId: string): Promise<ArchitectureVersion[]> {
    return this.send('GET', path('architectures', architectureId, 'versions'))
  }

  async restoreVersion(versionId: string, baseRevision?: number): Promise<Architecture> {
    if (baseRevision === undefined) throw new Error('restoring in the account has to say what it replaces')
    const answer = await this.ask<Architecture>('POST', path('versions', versionId, 'restore'), { baseRevision })
    if (answer.ok) return answer.body
    if (answer.code === 'changed_elsewhere') throw new AccountError('This design was changed somewhere else. Open it again to see the newer one first.')
    throw this.error(answer, versionId)
  }

  saveSimulationRun(architectureId: string, input: SaveSimulationRunInput): Promise<SimulationRun> {
    return this.send('POST', path('architectures', architectureId, 'runs'), { id: newId(RUN_PREFIX), ...input })
  }

  listSimulationRuns(architectureId: string): Promise<SimulationRun[]> {
    return this.send('GET', path('architectures', architectureId, 'runs'))
  }

  async deleteSimulationRun(runId: string): Promise<void> {
    await this.send('DELETE', path('runs', runId))
  }

  async clearSimulationRuns(architectureId: string): Promise<void> {
    await this.send('DELETE', path('architectures', architectureId, 'runs'))
  }

  async readWorkspace(): Promise<Workspace> {
    const workspace = await this.send<Workspace>('GET', path('workspace'))
    return { ...workspace, projects: workspace.projects.map(project) }
  }

  async addToWorkspace(workspace: Workspace): Promise<void> {
    await this.send('POST', path('workspace'), workspace)
  }

  private async latest(id: string): Promise<Architecture> {
    const latest = await this.getArchitecture(id)
    if (!latest) throw new NotFoundError('Architecture', id)
    return latest
  }

  private async find<T>(url: string): Promise<T | null> {
    const answer = await this.ask<T>('GET', url)
    if (answer.ok) return answer.body
    if (answer.status === 404) return null
    throw this.error(answer, url)
  }

  private async send<T>(method: string, url: string, body?: unknown): Promise<T> {
    const answer = await this.ask<T>(method, url, body)
    if (answer.ok) return answer.body
    throw this.error(answer, url)
  }

  private async ask<T>(method: string, url: string, body?: unknown): Promise<Answer<T>> {
    const headers: Record<string, string> = { 'X-Artimus-User': this.userId }
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    try {
      const response = await this.fetch(url, { method, headers, signal: AbortSignal.timeout(TIMEOUT_MS), ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
      if (response.ok) return { ok: true, body: (response.status === 204 ? undefined : await response.json()) as T }
      const problem = (await response.json().catch(() => null)) as { error?: { code?: unknown } } | null
      return { ok: false, status: response.status, code: String(problem?.error?.code ?? 'unknown') }
    } catch {
      return { ok: false, status: 0, code: 'unreachable' }
    }
  }

  private error({ status, code }: { status: number; code: string }, id: string): Error {
    if (code === 'not_found') return new NotFoundError('In your account', id)
    return new AccountError(MESSAGES[code] ?? (status === 0 || status >= 500 ? 'Your account cannot be reached right now.' : `The server refused it (${code}).`))
  }
}
