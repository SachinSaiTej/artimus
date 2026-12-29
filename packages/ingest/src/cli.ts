/**
 * artimus ingest <dir> [-o out.aal.json] [--name "System name"]
 *
 * Reads Python and Java source and infrastructure manifests under <dir> and
 * writes an AAL document. Only reads files; never runs anything from the repository.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { parseAalDocument, serializeAalDocument } from '@artimus/aal-spec'
import { IngestError } from './assemble'
import { ingestDirectory } from './ingest'

const USAGE = 'Usage: npm run ingest -- <dir> [-o out.aal.json] [--name "System name"] [--merge previous.aal.json]'

interface Args {
  dir: string
  out?: string
  name?: string
  merge?: string
}

function parseArgs(argv: string[]): Args {
  let dir: string | undefined
  let out: string | undefined
  let name: string | undefined
  let merge: string | undefined
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!
    if (arg === '-o' || arg === '--out') out = argv[++i]
    else if (arg === '--name') name = argv[++i]
    else if (arg === '--merge') merge = argv[++i]
    else if (arg === '-h' || arg === '--help') {
      process.stdout.write(`${USAGE}\n`)
      process.exit(0)
    } else if (arg.startsWith('-')) throw new Error(`Unknown option ${arg}`)
    else dir = arg
  }
  if (!dir) throw new Error('Missing <dir>')
  return { dir, ...(out ? { out } : {}), ...(name ? { name } : {}), ...(merge ? { merge } : {}) }
}

async function main(): Promise<void> {
  // npm runs workspace scripts from the package folder; resolve paths against where the user ran it.
  const cwd = process.env.INIT_CWD ?? process.cwd()
  const args = parseArgs(process.argv.slice(2))
  const root = path.resolve(cwd, args.dir)
  let previous
  if (args.merge) {
    const parsed = parseAalDocument(JSON.parse(readFileSync(path.resolve(cwd, args.merge), 'utf8')))
    if (!parsed.ok) throw new Error(`--merge file is not a valid AAL document: ${parsed.errors.map((e) => e.message).join('; ')}`)
    previous = parsed.document
  }
  const { doc, report } = await ingestDirectory(root, {
    ...(args.name ? { systemName: args.name } : {}),
    ...(previous ? { previous } : {}),
  })
  const log = (line: string) => process.stderr.write(`${line}\n`)
  const unread = Object.entries(report.code.unread).sort((a, b) => b[1] - a[1]).map(([language, n]) => `${language} (${n})`).join(', ')
  if (report.nothingFound) {
    // Writing an empty diagram, or merging "everything is gone", would only hide the problem.
    throw new IngestError(`nothing to show in ${root}: no services found in Python or Java code, docker-compose, Kubernetes, or Terraform files.${unread ? ` Languages it cannot read yet: ${unread}.` : ''}`, [])
  }
  const json = serializeAalDocument(doc)
  if (args.out) {
    writeFileSync(path.resolve(cwd, args.out), json)
  } else {
    process.stdout.write(json)
  }
  const languages = Object.entries(report.code.read).map(([language, n]) => `${n} ${language === 'java' ? 'Java' : 'Python'}`).join(' + ') || '0'
  log(`artimus ingest: ${languages} source file(s) and ${report.filesRead.length} infrastructure file(s) → ${report.componentCount} components, ${report.connectionCount} connections, ${report.flowCount} API path(s)`)
  for (const j of report.jobs) log(`  job      ${j.name}: ${j.timing} (${j.component})`)
  if (unread) log(`  not read ${unread}: only Python and Java are supported so far, so calls made by these files are missing`)
  for (const u of report.unrecognised.filter((l) => l.credential)) log(`  missing  ${u.name} looks like an outside service (${u.file}:${u.line}, with ${u.credential}), but Artimus has no rule for it, so it is not on the diagram`)
  const unknown = report.unrecognised.filter((l) => !l.credential).map((l) => l.name)
  if (unknown.length > 0) log(`  unknown  ${unknown.slice(0, 20).join(', ')}${unknown.length > 20 ? ` and ${unknown.length - 20} more` : ''}: no rule for these packages; if one talks to another system, that call is missing`)
  for (const u of report.unreached) log(`  unused?  ${u.from} → ${u.to}: the call is in the code, but no API or job was found that uses it`)
  for (const f of report.filesRead) log(`  read     ${f}`)
  for (const s of report.skipped) log(`  skipped  ${s}`)
  for (const n of report.notes) log(`  note     ${n}`)
  const warnings = report.issues.filter((i) => i.severity === 'warning')
  for (const w of warnings) log(`  warning  ${w.message}`)
  if (report.merge) {
    const m = report.merge
    log(`  merged   +${m.added.length} new, ${m.refreshed.length} refreshed, ${m.revived.length} revived, ${m.stale.length} marked stale (never deleted)`)
    for (const c of m.typeConflicts) log(`  kept     ${c.id} as ${c.kept} (source now suggests ${c.detected})`)
  }
  if (args.out) log(`  wrote    ${path.resolve(cwd, args.out)}`)
}

main().catch((err: unknown) => {
  if (err instanceof IngestError) {
    process.stderr.write(`artimus ingest: ${err.message}\n${err.issues.map((i) => `  ${i.severity} ${i.message}`).join('\n')}\n`)
  } else {
    process.stderr.write(`artimus ingest: ${err instanceof Error ? err.message : String(err)}\n${USAGE}\n`)
  }
  process.exit(1)
})
