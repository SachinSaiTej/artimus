/**
 * Editor ↔ persistence bootstrap. The editor works against one architecture at a
 * time; this resolves "which one" by remembering the last-opened id and falling
 * back to creating a starter project + architecture on first run. All storage
 * goes through the ArtimusRepository seam — no direct IndexedDB here.
 */
import { IndexedDbRepository } from '../persistence/indexeddb-repository'
import type { Architecture, ArtimusRepository } from '../persistence/repository'

const LAST_ARCH_KEY = 'artimus.editor.lastArchitectureId'

export function createRepository(): ArtimusRepository {
  return new IndexedDbRepository('artimus')
}

/** Resolve the architecture to open: remembered one, else first, else create a starter. */
export async function openWorkspace(repo: ArtimusRepository): Promise<Architecture> {
  const remembered = readLastArchitectureId()
  if (remembered) {
    const arch = await repo.getArchitecture(remembered)
    if (arch) return arch
  }

  const projects = await repo.listProjects()
  for (const project of projects) {
    const architectures = await repo.listArchitectures(project.id)
    const first = architectures[0]
    if (first) {
      rememberArchitectureId(first.id)
      return first
    }
  }

  const project = await repo.createProject({ name: 'My First System' })
  const architecture = await repo.createArchitecture({
    projectId: project.id,
    name: 'Untitled Architecture',
  })
  rememberArchitectureId(architecture.id)
  return architecture
}

export function rememberArchitectureId(id: string): void {
  try {
    localStorage.setItem(LAST_ARCH_KEY, id)
  } catch {
    // Non-fatal: private mode / storage disabled just means no "resume last".
  }
}

function readLastArchitectureId(): string | null {
  try {
    return localStorage.getItem(LAST_ARCH_KEY)
  } catch {
    return null
  }
}
