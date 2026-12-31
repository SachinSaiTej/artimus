/**
 * This browser and the account as one. Every project is in exactly one of the two, and everything
 * inside it is kept there too. Nothing moves by itself: `copyProjects` is the only way across.
 *
 * Ids are never in both places, because a copy always gets new ones.
 */
import type { AalDocument } from '@artimus/aal-spec'
import { asCopies, pickProjects } from './backup'
import type {
  Architecture,
  ArchitectureVersion,
  ArtimusRepository,
  CreateArchitectureInput,
  CreateProjectInput,
  ListProjectsOptions,
  Place,
  Project,
  ProjectViewSettings,
  SaveSimulationRunInput,
  SimulationRun,
  Workspace,
} from './repository'

export class PlacesRepository implements ArtimusRepository {
  private readonly browser: ArtimusRepository
  private account: ArtimusRepository | null = null
  private readonly settled: Promise<void>
  private settle: () => void = () => {}
  /** Ids of projects, architectures, snapshots, and runs that were seen in the account. */
  private readonly inAccount = new Set<string>()
  private readonly onProblem: (message: string | null) => void

  /** `onProblem`: the projects in the account could not be listed, or null when they could again. */
  constructor(browser: ArtimusRepository, onProblem: (message: string | null) => void = () => {}) {
    this.browser = browser
    this.onProblem = onProblem
    this.settled = new Promise((resolve) => (this.settle = resolve))
  }

  /** Once it is known who is signed in, and again whenever that changes. Null: nobody. */
  setAccount(account: ArtimusRepository | null): void {
    this.account = account
    this.inAccount.clear()
    this.settle()
  }

  // --- Projects ---

  async createProject({ place = 'browser', ...input }: CreateProjectInput): Promise<Project> {
    return this.placed(await this.at(place).createProject(input), place)
  }

  async getProject(id: string): Promise<Project | null> {
    const here = await this.browser.getProject(id)
    if (here) return this.placed(here, 'browser')
    await this.settled
    const there = await this.account?.getProject(id)
    return there ? this.placed(there, 'account') : null
  }

  /** Never waits for the account to be known, and never fails because of it: see `onProblem`. */
  async listProjects(options?: ListProjectsOptions): Promise<Project[]> {
    const [here, there] = await Promise.all([this.browser.listProjects(options), this.listAccount(options)])
    return [...there.map((p) => this.placed(p, 'account')), ...here.map((p) => this.placed(p, 'browser'))]
  }

  private async listAccount(options?: ListProjectsOptions): Promise<Project[]> {
    const { account } = this
    if (!account) return []
    try {
      const list = await account.listProjects(options)
      this.onProblem(null)
      return list
    } catch (error) {
      this.onProblem(error instanceof Error ? error.message : String(error))
      return []
    }
  }

  async renameProject(id: string, name: string): Promise<Project> {
    return this.inPlaceOfProject(id, (repo) => repo.renameProject(id, name))
  }
  async duplicateProject(id: string): Promise<Project> {
    return this.inPlaceOfProject(id, (repo) => repo.duplicateProject(id))
  }
  async setProjectArchived(id: string, archived: boolean): Promise<Project> {
    return this.inPlaceOfProject(id, (repo) => repo.setProjectArchived(id, archived))
  }
  async saveProjectView(id: string, view: ProjectViewSettings): Promise<Project> {
    return this.inPlaceOfProject(id, (repo) => repo.saveProjectView(id, view))
  }
  async deleteProject(id: string): Promise<void> {
    await this.at(await this.placeOfProject(id)).deleteProject(id)
  }

  /** Under new ids and all or nothing. The originals stay as they are. */
  async copyProjects(ids: readonly string[], to: Place): Promise<Project[]> {
    const from = this.at(to === 'account' ? 'browser' : 'account')
    const copies = asCopies(pickProjects(await from.readWorkspace(), new Set(ids)))
    await this.at(to).addToWorkspace(withoutPlaces(copies))
    return copies.projects.map((p) => this.placed(p, to))
  }

  // --- Architectures ---

  async createArchitecture(input: CreateArchitectureInput): Promise<Architecture> {
    const place = await this.placeOfProject(input.projectId)
    return this.seen(await this.at(place).createArchitecture(input), place)
  }

  async getArchitecture(id: string): Promise<Architecture | null> {
    const here = this.inAccount.has(id) ? null : await this.browser.getArchitecture(id)
    if (here) return here
    await this.settled
    const there = await this.account?.getArchitecture(id)
    return there ? this.seen(there, 'account') : null
  }

  async listArchitectures(projectId: string): Promise<Architecture[]> {
    const place = await this.placeOfProject(projectId)
    return (await this.at(place).listArchitectures(projectId)).map((a) => this.seen(a, place))
  }

  async saveArchitecture(id: string, aal: AalDocument, baseRevision?: number): Promise<Architecture> {
    return (await this.repoOfArchitecture(id)).saveArchitecture(id, aal, baseRevision)
  }
  async renameArchitecture(id: string, name: string): Promise<Architecture> {
    return (await this.repoOfArchitecture(id)).renameArchitecture(id, name)
  }
  async deleteArchitecture(id: string): Promise<void> {
    return (await this.repoOfArchitecture(id)).deleteArchitecture(id)
  }

  // --- Snapshots and runs: only reached through their architecture, which was listed before ---

  async createVersion(architectureId: string, label: string): Promise<ArchitectureVersion> {
    const place = await this.placeOfArchitecture(architectureId)
    return this.seen(await this.at(place).createVersion(architectureId, label), place)
  }
  async listVersions(architectureId: string): Promise<ArchitectureVersion[]> {
    const place = await this.placeOfArchitecture(architectureId)
    return (await this.at(place).listVersions(architectureId)).map((v) => this.seen(v, place))
  }
  async restoreVersion(versionId: string, baseRevision?: number): Promise<Architecture> {
    return this.at(this.inAccount.has(versionId) ? 'account' : 'browser').restoreVersion(versionId, baseRevision)
  }
  async saveSimulationRun(architectureId: string, input: SaveSimulationRunInput): Promise<SimulationRun> {
    const place = await this.placeOfArchitecture(architectureId)
    return this.seen(await this.at(place).saveSimulationRun(architectureId, input), place)
  }
  async listSimulationRuns(architectureId: string): Promise<SimulationRun[]> {
    const place = await this.placeOfArchitecture(architectureId)
    return (await this.at(place).listSimulationRuns(architectureId)).map((r) => this.seen(r, place))
  }
  async deleteSimulationRun(runId: string): Promise<void> {
    return this.at(this.inAccount.has(runId) ? 'account' : 'browser').deleteSimulationRun(runId)
  }
  async clearSimulationRuns(architectureId: string): Promise<void> {
    return (await this.repoOfArchitecture(architectureId)).clearSimulationRuns(architectureId)
  }

  // --- Everything at once ---

  /** Fails when the account cannot be read: a backup that silently leaves it out would be worse. */
  async readWorkspace(place?: Place): Promise<Workspace> {
    const read = async (at: Place): Promise<Workspace> => {
      const workspace = await this.at(at).readWorkspace()
      return { ...workspace, projects: workspace.projects.map((p) => ({ ...p, place: at })) }
    }
    if (place) return read(place)
    if (!this.account) return read('browser')
    const [here, there] = await Promise.all([read('browser'), read('account')])
    return {
      projects: [...here.projects, ...there.projects],
      architectures: [...here.architectures, ...there.architectures],
      versions: [...here.versions, ...there.versions],
      simulationRuns: [...here.simulationRuns, ...there.simulationRuns],
    }
  }

  async addToWorkspace(workspace: Workspace, place: Place = 'browser'): Promise<void> {
    await this.at(place).addToWorkspace(withoutPlaces(workspace))
  }

  // --- Which of the two ---

  private at(place: Place): ArtimusRepository {
    if (place === 'browser') return this.browser
    if (!this.account) throw new Error('You are not signed in.')
    return this.account
  }

  private async placeOfProject(id: string): Promise<Place> {
    if (this.inAccount.has(id)) return 'account'
    // Unknown in both: the browser says "not found" for it.
    return (await this.getProject(id))?.place ?? 'browser'
  }

  private async placeOfArchitecture(id: string): Promise<Place> {
    if (!this.inAccount.has(id)) await this.getArchitecture(id)
    return this.inAccount.has(id) ? 'account' : 'browser'
  }

  private async repoOfArchitecture(id: string): Promise<ArtimusRepository> {
    return this.at(await this.placeOfArchitecture(id))
  }

  private async inPlaceOfProject(id: string, change: (repo: ArtimusRepository) => Promise<Project>): Promise<Project> {
    const place = await this.placeOfProject(id)
    return this.placed(await change(this.at(place)), place)
  }

  private placed(project: Project, place: Place): Project {
    return { ...this.seen(project, place), place }
  }

  private seen<T extends { id: string }>(item: T, place: Place): T {
    if (place === 'account') this.inAccount.add(item.id)
    return item
  }
}

/** Where something is kept and how often it was saved belong to the place it was in. */
function withoutPlaces(workspace: Workspace): Workspace {
  return {
    ...workspace,
    projects: workspace.projects.map(({ place: _, ...p }) => p),
    architectures: workspace.architectures.map(({ revision: _, ...a }) => a),
  }
}
