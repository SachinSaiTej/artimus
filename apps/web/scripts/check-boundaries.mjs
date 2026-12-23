#!/usr/bin/env node
/**
 * Architecture boundary guard.
 *
 * Persistence goes through the `ArtimusRepository` seam (AI_HANDOFF.md §2.5):
 * ONLY files under src/persistence/ may import the storage backend (`idb`).
 * UI code talks to the repository interface, never to IndexedDB directly, so
 * the FastAPI backend can replace it with zero caller changes.
 */
import { readdir, readFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const SRC = join(ROOT, 'src')
const ALLOWED_PREFIX = join('src', 'persistence')
const STORAGE_IMPORT = /\bfrom\s+['"]idb(\/[^'"]*)?['"]|\bimport\s+['"]idb(\/[^'"]*)?['"]|\bindexedDB\b/

async function* walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) yield* walk(full)
    else if (/\.(ts|tsx)$/.test(entry.name)) yield full
  }
}

const violations = []
for await (const file of walk(SRC)) {
  const rel = relative(ROOT, file)
  if (rel.startsWith(ALLOWED_PREFIX)) continue
  const source = await readFile(file, 'utf8')
  source.split('\n').forEach((line, i) => {
    if (STORAGE_IMPORT.test(line)) violations.push({ rel, line: i + 1, text: line.trim() })
  })
}

if (violations.length > 0) {
  console.error('\n✖ Architecture boundary violated: storage backend used outside src/persistence/\n')
  for (const v of violations) console.error(`  ${v.rel}:${v.line}\n    ${v.text}`)
  console.error('\nGo through the ArtimusRepository seam instead.\n')
  process.exit(1)
}

console.log('✓ Architecture boundary intact — storage confined to src/persistence/')
