/**
 * The persistence seam. Everything above persistence talks to this interface,
 * never to IndexedDB or the server directly. IndexedDbRepository keeps designs in
 * this browser, AccountRepository in the account, and PlacesRepository is both in
 * one. This is the same decoupling discipline as the canvas adapter.
 */
import type { AalDocument } from '@artimus/aal-spec'
import type { Fault, SimulationSummary } from '@artimus/simulation-engine'

/**
 * How the user arranged the project view. What the view shows is worked out from
 * the services each time; only choices that cannot be derived are stored.
 */
export interface ProjectViewSettings {
  /** Box positions with every service shown. */
  positions?: Record<string, { x: number; y: number }>
  /** Box positions for the current selection of services. */
  selectionPositions?: Record<string, { x: number; y: number }>
  /** Something that matched no service → the architecture the user linked it to. */
  links?: Record<string, string>
  /** Services left out, so that newly imported ones show up by themselves. */
  hidden?: string[]
  /** Services whose databases and other parts are listed. */
  expanded?: string[]
  /** With some services hidden: name those that talk to the shown ones. */
  neighbours?: boolean
}

/** Where a project is kept. */
export type Place = 'browser' | 'account'

export interface Project {
  id: string
  name: string
  archived: boolean
  view?: ProjectViewSettings
  /** Only known where there can be both: see PlacesRepository. */
  place?: Place
  /** ISO-8601 timestamps. */
  createdAt: string
  updatedAt: string
}

export interface Architecture {
  id: string
  projectId: string
  name: string
  /** The canonical AAL document — the source of truth for this architecture. */
  aal: AalDocument
  /** In an account: goes up with every save, so that a save can say what it started from. */
  revision?: number
  createdAt: string
  updatedAt: string
}

export interface ArchitectureVersion {
  id: string
  architectureId: string
  label: string
  /** Immutable snapshot of the AAL document at capture time. */
  aal: AalDocument
  createdAt: string
}

/** The workload + injected faults a simulation was run with. */
export interface SimulationRunConfig {
  entryComponentId: string
  arrivalRatePerSec: number
  faults: Fault[]
}

/** A persisted simulation run: its configuration + the engine's summary. */
export interface SimulationRun {
  id: string
  architectureId: string
  label: string
  config: SimulationRunConfig
  summary: SimulationSummary
  createdAt: string
}

export interface SaveSimulationRunInput {
  label: string
  config: SimulationRunConfig
  summary: SimulationSummary
}

export interface CreateProjectInput {
  name: string
  place?: Place
}

export interface CreateArchitectureInput {
  projectId: string
  name: string
  /** Optional initial document; when omitted a valid empty AAL document is created. */
  aal?: AalDocument
}

export interface ListProjectsOptions {
  includeArchived?: boolean
}

/** Everything the repository holds, exactly as stored: archived projects, snapshots, and saved runs too. */
export interface Workspace {
  projects: Project[]
  architectures: Architecture[]
  versions: ArchitectureVersion[]
  simulationRuns: SimulationRun[]
}

/** Thrown when an operation targets an entity that does not exist. */
export class NotFoundError extends Error {
  constructor(entity: string, id: string) {
    super(`${entity} not found: ${id}`)
    this.name = 'NotFoundError'
  }
}

/** Someone saved this design since it was opened here. Nothing was overwritten. */
export class ChangedElsewhereError extends Error {
  readonly latest: Architecture
  constructor(latest: Architecture) {
    super('This design was changed somewhere else')
    this.name = 'ChangedElsewhereError'
    this.latest = latest
  }
}

export interface ArtimusRepository {
  // --- Projects ---
  createProject(input: CreateProjectInput): Promise<Project>
  getProject(id: string): Promise<Project | null>
  listProjects(options?: ListProjectsOptions): Promise<Project[]>
  renameProject(id: string, name: string): Promise<Project>
  /** Deep-copies the project and its architectures (latest state) under new ids. */
  duplicateProject(id: string): Promise<Project>
  setProjectArchived(id: string, archived: boolean): Promise<Project>
  /** Its architectures, their snapshots, and their runs go with it. */
  deleteProject(id: string): Promise<void>
  /** Stores the arrangement of the project view. Not an edit: `updatedAt` stays. */
  saveProjectView(id: string, view: ProjectViewSettings): Promise<Project>

  // --- Architectures ---
  createArchitecture(input: CreateArchitectureInput): Promise<Architecture>
  getArchitecture(id: string): Promise<Architecture | null>
  listArchitectures(projectId: string): Promise<Architecture[]>
  /**
   * Persists a new AAL document for the architecture and bumps `updatedAt`.
   * `baseRevision`: the `revision` of the architecture that was edited. In an account, a newer one
   * is not overwritten: throws ChangedElsewhereError.
   */
  saveArchitecture(id: string, aal: AalDocument, baseRevision?: number): Promise<Architecture>
  renameArchitecture(id: string, name: string): Promise<Architecture>
  deleteArchitecture(id: string): Promise<void>

  // --- Versions (named snapshots) ---
  /** Captures the architecture's current AAL document as an immutable snapshot. */
  createVersion(architectureId: string, label: string): Promise<ArchitectureVersion>
  listVersions(architectureId: string): Promise<ArchitectureVersion[]>
  /** Copies a snapshot back onto its architecture. The snapshot is left unchanged. */
  restoreVersion(versionId: string, baseRevision?: number): Promise<Architecture>

  // --- Simulation run history ---
  /** Records one simulation run (config + summary) for an architecture. */
  saveSimulationRun(architectureId: string, input: SaveSimulationRunInput): Promise<SimulationRun>
  listSimulationRuns(architectureId: string): Promise<SimulationRun[]>
  deleteSimulationRun(runId: string): Promise<void>
  clearSimulationRuns(architectureId: string): Promise<void>

  // --- Everything at once (backup and restore) ---
  readWorkspace(): Promise<Workspace>
  /**
   * Adds entities with the ids and dates they come with. All or nothing: when an
   * id is taken or a write fails, nothing is added. Never replaces anything.
   */
  addToWorkspace(workspace: Workspace): Promise<void>
}
