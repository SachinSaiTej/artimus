/** Read every Python and Java file under a directory, and say what was not read. */
import type { FileFacts } from './facts'
import { isProductionSource, languageOf, unreadLanguageOf } from './languages'
import { loadGrammars, readSource } from './reader'
import { readCandidateFiles } from '../walk'

export const MAX_SOURCE_FILES = 20_000

export interface CodeCoverage {
  /** Files read, per language. */
  read: Record<string, number>
  /** Files in languages Artimus does not read yet. */
  unread: Record<string, number>
  /** Test, example, doc, and generated files left out on purpose. */
  excluded: number
  /** Read, but with syntax the parser did not understand. */
  partial: string[]
  /** Not read at all, with the reason. */
  failed: string[]
}

export interface Codebase {
  files: FileFacts[]
  coverage: CodeCoverage
}

export async function readCodebase(root: string): Promise<Codebase> {
  const coverage: CodeCoverage = { read: {}, unread: {}, excluded: 0, partial: [], failed: [] }
  const count = (into: Record<string, number>, key: string) => (into[key] = (into[key] ?? 0) + 1)
  const walk = readCandidateFiles(
    root,
    (path) => {
      const language = languageOf(path)
      const unread = language ? undefined : unreadLanguageOf(path)
      if (!language && !unread) return false
      if (!isProductionSource(path)) {
        coverage.excluded++
        return false
      }
      if (unread) count(coverage.unread, unread)
      return language !== undefined
    },
    MAX_SOURCE_FILES,
  )
  coverage.failed.push(...walk.skipped)

  // Outside the per-file handling: a broken installation is not an unreadable file.
  if (walk.files.length > 0) await loadGrammars()
  const files: FileFacts[] = []
  for (const file of walk.files) {
    const language = languageOf(file.path)!
    try {
      const facts = await readSource(file, language)
      files.push(facts)
      count(coverage.read, language)
      if (facts.partial) coverage.partial.push(file.path)
    } catch (err) {
      coverage.failed.push(`${file.path} (${err instanceof Error ? err.message : String(err)})`)
    }
  }
  return { files, coverage }
}
