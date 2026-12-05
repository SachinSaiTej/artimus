#!/usr/bin/env node
/**
 * Architecture boundary guard.
 *
 * The core decoupling rule of this project (see README "The Seam"):
 *   ONLY files under src/canvas-adapter/ may import `tldraw` / `@tldraw/*`.
 *
 * Everything above the adapter speaks `ArchitectureModel` and the
 * `CanvasRenderer` seam — never the rendering backend. This script fails CI
 * if that rule is ever violated, so the decoupling cannot silently rot.
 */
import { readdir, readFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const SRC = join(ROOT, 'src')

/** Only this subtree is allowed to touch the rendering backend. */
const ALLOWED_PREFIX = join('src', 'canvas-adapter')

/** Matches `from 'tldraw'`, `from '@tldraw/x'`, and bare `import 'tldraw/...'`. */
const TLDRAW_IMPORT = /\bfrom\s+['"]tldraw(\/[^'"]*)?['"]|\bfrom\s+['"]@tldraw\/[^'"]*['"]|\bimport\s+['"]tldraw(\/[^'"]*)?['"]/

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
    if (TLDRAW_IMPORT.test(line)) {
      violations.push({ rel, line: i + 1, text: line.trim() })
    }
  })
}

if (violations.length > 0) {
  console.error('\n✖ Architecture boundary violated: tldraw imported outside src/canvas-adapter/\n')
  for (const v of violations) console.error(`  ${v.rel}:${v.line}\n    ${v.text}`)
  console.error(
    '\nMove rendering-backend usage into src/canvas-adapter/ and expose it through the CanvasRenderer seam.\n',
  )
  process.exit(1)
}

console.log('✓ Architecture boundary intact — tldraw confined to src/canvas-adapter/')
