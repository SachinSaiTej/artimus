/**
 * Read candidate files under a root. Read-only and defensive: never
 * follows symlinks, skips dependency/build/VCS folders, caps file size and count.
 */
import { lstatSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import type { SourceFile } from './types'

export const SKIPPED_DIRECTORIES = new Set([
  '.git', 'node_modules', 'vendor', 'dist', 'build', 'target', '.terraform', '.venv', 'venv', '__pycache__', '.next', 'coverage',
])
export const MAX_FILE_BYTES = 1_000_000
export const MAX_FILES = 5_000

export interface WalkResult {
  files: SourceFile[]
  skipped: string[]
}

export function readCandidateFiles(root: string, matches: (relativePath: string) => boolean, maxFiles = MAX_FILES): WalkResult {
  const files: SourceFile[] = []
  const skipped: string[] = []
  let visited = 0
  let truncated = false
  const visit = (dir: string): void => {
    let entries: string[]
    try {
      entries = readdirSync(dir).sort()
    } catch {
      skipped.push(`${path.relative(root, dir) || '.'} (unreadable directory)`)
      return
    }
    for (const entry of entries) {
      if (truncated) return
      const full = path.join(dir, entry)
      const rel = path.relative(root, full).split(path.sep).join('/')
      const stat = lstatSync(full)
      if (stat.isSymbolicLink()) continue
      if (stat.isDirectory()) {
        if (!SKIPPED_DIRECTORIES.has(entry)) visit(full)
        continue
      }
      if (!stat.isFile() || !matches(rel)) continue
      if (visited >= maxFiles) {
        truncated = true
        skipped.push(`${rel} and everything after it (more than ${maxFiles} files)`)
        return
      }
      visited++
      if (stat.size > MAX_FILE_BYTES) {
        skipped.push(`${rel} (larger than ${MAX_FILE_BYTES} bytes)`)
        continue
      }
      files.push({ path: rel, text: readFileSync(full, 'utf8') })
    }
  }
  visit(root)
  return { files, skipped }
}
