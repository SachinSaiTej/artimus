/** What the command palette can run, and how typed words find it. */
import type { ArtimusRepository } from '../persistence/repository'

export interface Command {
  /** Unique within one page. */
  id: string
  group: string
  label: string
  hint?: string
  /** Found by these too, though they are not shown. */
  keywords?: string
  run: () => void
}

const words = (text: string): string[] => text.toLowerCase().split(/\s+/).filter(Boolean)

function score(command: Command, query: readonly string[]): number {
  const label = command.label.toLowerCase()
  const rest = `${command.group} ${command.hint ?? ''} ${command.keywords ?? ''}`.toLowerCase()
  let total = 0
  for (const word of query) {
    const at = label.indexOf(word)
    if (at === 0) total += 4
    else if (at > 0) total += /[^a-z0-9]/.test(label[at - 1]!) ? 3 : 2
    else if (rest.includes(word)) total += 1
    else return 0
  }
  return total
}

/** Every typed word has to match. Best first; equal ones keep their order. */
export function findCommands(commands: readonly Command[], query: string): Command[] {
  const typed = words(query)
  if (typed.length === 0) return [...commands]
  return commands
    .map((command) => ({ command, score: score(command, typed) }))
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((c) => c.command)
}

export interface Destinations {
  openArchitecture: (id: string) => void
  openProject: (id: string) => void
}

/** Opens any design or project from anywhere. `current`: the one that is open. */
export async function openCommands(repo: ArtimusRepository, to: Destinations, current?: string): Promise<Command[]> {
  const projects = await repo.listProjects()
  const lists = await Promise.all(projects.map((p) => repo.listArchitectures(p.id)))
  return projects.flatMap((project, i) => {
    const designs = lists[i]!
    return [
      ...(designs.length >= 2 && project.id !== current
        ? [{ id: `open:${project.id}`, group: 'Open', label: project.name, hint: 'Whole project', run: () => to.openProject(project.id) }]
        : []),
      ...designs
        .filter((d) => d.id !== current)
        .map((d) => ({ id: `open:${d.id}`, group: 'Open', label: d.name, hint: project.name, run: () => to.openArchitecture(d.id) })),
    ]
  })
}
