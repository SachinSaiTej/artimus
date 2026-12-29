/**
 * Split a repository into deployable projects. A project is a folder with a
 * build file or a Dockerfile; a folder holding several runnable web apps becomes
 * one project per app. Projects that cannot run on their own are libraries.
 */
import { parseAllDocuments, isMap, isScalar, isSeq, LineCounter } from 'yaml'
import type { FileFacts, UrlFact } from './facts'
import { urlsIn } from './facts'
import { libraryOfModule } from './libraries'
import type { SourceFile } from '../types'

export interface ConfigValue {
  key: string
  value: string
  file: string
  line: number
}

export interface GatewayRoute {
  /** Public path pattern, e.g. `/api/vet/**`. */
  path: string
  target: Pick<UrlFact, 'host' | 'port'>
  /** Leading segments removed before forwarding. */
  strip: number
  file: string
  line: number
}

export interface Project {
  /** Folder relative to the repository root; `''` for the root. */
  dir: string
  /** Stable id, also used in provenance keys. */
  id: string
  name: string
  /** Other names it goes by, normalised: folder, artifact, Spring application name. */
  aliases: Set<string>
  language: string
  files: FileFacts[]
  /** Declared dependencies, lower-cased. */
  dependencies: Set<string>
  /** Build file or Dockerfile that defines it. */
  definedBy?: string
  dockerfile: boolean
  ports: number[]
  config: ConfigValue[]
  gateway: GatewayRoute[]
  /** Path every endpoint is served under. */
  contextPath: string
  /** Where the program starts. */
  entry?: { file: string; line: number }
}

const BUILD_FILE = /(^|\/)(pom\.xml|build\.gradle(\.kts)?|pyproject\.toml|requirements[\w.-]*\.(txt|in)|Pipfile|setup\.py|Dockerfile)$/
const CONFIG_FILE = /(^|\/)(src\/main\/resources|config)\/([\w./-]*\/)?[\w-]+\.(ya?ml|properties)$/

export function isProjectFile(path: string): boolean {
  return BUILD_FILE.test(path) || CONFIG_FILE.test(path)
}

/** `Product Catalog-Service` → `productcatalog`: names compared without punctuation or role suffix. */
export function normalizeName(name: string): string {
  const flat = name.toLowerCase().replace(/[^a-z0-9]/g, '')
  const trimmed = flat.replace(/(microservice|service|svc|server|app|api)$/, '')
  return trimmed.length >= 2 ? trimmed : flat
}

const dirOf = (path: string): string => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '')
const baseOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1)
const isUnder = (path: string, dir: string): boolean => dir === '' || path === dir || path.startsWith(`${dir}/`)

function readDependencies(file: SourceFile): { names: string[]; artifact?: string } {
  const base = baseOf(file.path)
  if (base === 'pom.xml') {
    const xml = file.text.replace(/<!--[\s\S]*?-->/g, '')
    const own = xml.replace(/<(parent|dependencies|dependencyManagement|build|profiles)>[\s\S]*?<\/\1>/g, '')
    const declared = xml.replace(/<(dependencyManagement|build)>[\s\S]*?<\/\1>/g, '')
    const names = [...declared.matchAll(/<dependency>([\s\S]*?)<\/dependency>/g)]
      .filter((m) => !/<scope>\s*test\s*<\/scope>/.test(m[1]!))
      .map((m) => /<artifactId>\s*([^<\s]+)/.exec(m[1]!)?.[1]).filter((n): n is string => Boolean(n))
    const artifact = /<artifactId>\s*([^<\s]+)/.exec(own)?.[1]
    return { names, ...(artifact ? { artifact } : {}) }
  }
  if (base.startsWith('build.gradle')) {
    const names = [...file.text.matchAll(/^\s*(?:implementation|api|runtimeOnly|compileOnly|compile)\s*\(?\s*(?:platform\()?["'][^:"']+:([^:"']+)/gm)].map((m) => m[1]!)
    const projects = [...file.text.matchAll(/^\s*(?:implementation|api|compile)\s*\(?\s*project\(\s*["']:?([^"')]+)/gm)].map((m) => m[1]!.split(':').pop()!)
    return { names: [...names, ...projects] }
  }
  const python = (text: string): string[] => [...text.matchAll(/["']([A-Za-z0-9][\w.-]*)(?:\[[^\]]*\])?\s*(?:[<>=!~;@][^"']*)?["']/g)].map((m) => m[1]!)
  if (base === 'pyproject.toml' || base === 'Pipfile') {
    const lists = [...file.text.matchAll(/^dependencies\s*=\s*\[([\s\S]*?)^\]/gm)].flatMap((m) => python(m[1]!))
    const tables = [...file.text.matchAll(/^\[(?:tool\.poetry\.dependencies|packages)\]\n([\s\S]*?)(?=^\[|$(?![\s\S]))/gm)]
      .flatMap((m) => [...m[1]!.matchAll(/^([A-Za-z0-9][\w.-]*)\s*=/gm)].map((d) => d[1]!)).filter((n) => n !== 'python')
    const artifact = /^\[(?:project|tool\.poetry)\]\n(?:(?!\[)[^\n]*\n)*?name\s*=\s*["']([^"']+)/m.exec(file.text)?.[1]
    return { names: [...lists, ...tables], ...(artifact ? { artifact } : {}) }
  }
  if (base === 'setup.py') return { names: python(/install_requires\s*=\s*\[([\s\S]*?)\]/.exec(file.text)?.[1] ?? '') }
  if (/^requirements/.test(base)) return { names: [...file.text.matchAll(/^\s*([A-Za-z0-9][\w.-]*)/gm)].map((m) => m[1]!) }
  return { names: [] }
}

/** `${NAME:default}` → `default`; anything else unresolved is dropped. */
const withDefaults = (value: string): string => value.replace(/\$\{[^{}:]*:([^{}]*)\}/g, '$1').replace(/\$\{[^{}]*\}/g, '')

export function readConfig(file: SourceFile): ConfigValue[] {
  if (file.path.endsWith('.properties')) {
    return file.text.split('\n').flatMap((l, i) => {
      const m = /^\s*([\w.[\]-]+)\s*[=:]\s*(.*)$/.exec(l)
      return m ? [{ key: m[1]!, value: withDefaults(m[2]!.trim()), file: file.path, line: i + 1 }] : []
    })
  }
  const lines = new LineCounter()
  const out: ConfigValue[] = []
  const visit = (node: unknown, key: string): void => {
    if (isMap(node)) for (const pair of node.items) visit(pair.value, key ? `${key}.${String(isScalar(pair.key) ? pair.key.value : pair.key)}` : String(isScalar(pair.key) ? pair.key.value : pair.key))
    else if (isSeq(node)) node.items.forEach((item, i) => visit(item, `${key}[${i}]`))
    else if (isScalar(node) && node.value !== null) out.push({ key, value: withDefaults(String(node.value)), file: file.path, line: lines.linePos(node.range?.[0] ?? 0).line })
  }
  try {
    const parsed = parseAllDocuments(file.text, { lineCounter: lines, uniqueKeys: false })
    if (Array.isArray(parsed)) for (const doc of parsed) if (doc.errors.length === 0) visit(doc.contents, '')
  } catch {
    return [] // Templated or malformed configuration is not evidence of anything.
  }
  return out
}

/** Spring Cloud Gateway (`routes[n].uri` + `Path=`) and Zuul (`zuul.routes.<name>.path`). */
export function readGatewayRoutes(config: readonly ConfigValue[]): GatewayRoute[] {
  const groups = new Map<string, ConfigValue[]>()
  for (const c of config) {
    const prefix = /^(.*\broutes\[\d+\])\./.exec(c.key)?.[1] ?? /^(zuul\.routes\.[^.]+)\./.exec(c.key)?.[1]
    if (prefix) groups.set(`${c.file}:${prefix}`, [...(groups.get(`${c.file}:${prefix}`) ?? []), c])
  }
  const routes: GatewayRoute[] = []
  for (const values of groups.values()) {
    const find = (suffix: string) => values.find((v) => v.key.endsWith(suffix))
    const uri = find('.uri') ?? find('.url')
    const service = find('.serviceId')
    const target = uri ? urlsIn(uri.value)[0] : service ? { host: service.value.toLowerCase() } : undefined
    if (!target) continue
    const strip = Number(values.map((v) => /^StripPrefix=(\d+)$/.exec(v.value)?.[1]).find(Boolean) ?? 0)
    const paths = values.flatMap((v) => (v.key.endsWith('.path') ? [v] : /^Path=/.test(v.value) ? v.value.slice(5).split(',').map((p) => ({ ...v, value: p.trim() })) : []))
    for (const p of paths) routes.push({ path: p.value, target: { host: target.host, ...('port' in target && target.port ? { port: target.port } : {}) }, strip, file: p.file, line: p.line })
  }
  return routes
}

const APP_CONSTRUCTOR = /^(?:\w+\.)?(FastAPI|Flask|Sanic|Quart|Starlette|Litestar|Celery)$/
const START_FILE = /(^|\/)(main|app|server|manage|wsgi|asgi|run|worker|__main__)\.py$/

function entryOf(file: FileFacts): number | undefined {
  if (file.language === 'java') {
    const app = file.annotations.find((a) => /^(SpringBootApplication|QuarkusMain|EnableAutoConfiguration)$/.test(a.name))
    return app?.line ?? file.symbols.find((s) => s.kind === 'function' && s.name === 'main' && s.parent)?.line
  }
  const app = file.bindings.find((b) => b.from && APP_CONSTRUCTOR.test(b.from))
  const run = file.calls.find((c) => !c.in && /(^|\.)(run|serve|run_app|start|serve_forever)$/.test(c.callee))
  return app?.line ?? run?.line ?? (START_FILE.test(file.path) ? 1 : file.imports.find((i) => libraryOfModule(i.module)?.kind === 'load-test')?.line)
}

/** Files a Python entry file needs, following imports inside the project. */
function importClosure(entry: FileFacts, files: readonly FileFacts[]): FileFacts[] {
  const byTail = new Map<string, FileFacts[]>()
  for (const f of files) {
    const tail = baseOf(f.path) === '__init__.py' ? baseOf(dirOf(f.path)) : baseOf(f.path).replace(/\.py$/, '')
    byTail.set(tail, [...(byTail.get(tail) ?? []), f])
  }
  const reached = new Set([entry])
  for (const file of reached) for (const imp of file.imports) for (const tail of [imp.module.split('.').pop()!, ...imp.names]) for (const f of byTail.get(tail) ?? []) reached.add(f)
  return files.filter((f) => reached.has(f))
}

export function discoverProjects(files: readonly FileFacts[], projectFiles: readonly SourceFile[], repositoryName: string): Project[] {
  const roots = new Map<string, { definedBy: string; docker: boolean; dependencies: Set<string>; artifact?: string }>()
  for (const file of projectFiles.filter((f) => BUILD_FILE.test(f.path))) {
    let dir = dirOf(file.path)
    if (/^requirements$/i.test(baseOf(dir))) dir = dirOf(dir)
    if (!files.some((f) => isUnder(f.path, dir))) continue
    const docker = baseOf(file.path) === 'Dockerfile'
    const root = roots.get(dir) ?? { definedBy: file.path, docker: false, dependencies: new Set<string>() }
    if (docker) root.docker = true
    else if (baseOf(root.definedBy) === 'Dockerfile') root.definedBy = file.path
    const { names, artifact } = readDependencies(file)
    for (const n of names) root.dependencies.add(n.toLowerCase())
    if (artifact) root.artifact = artifact
    roots.set(dir, root)
  }

  const owned = new Map<string, FileFacts[]>()
  const dirs = [...roots.keys()].sort((a, b) => b.length - a.length)
  for (const f of files) {
    const dir = dirs.find((d) => isUnder(f.path, d)) ?? ''
    owned.set(dir, [...(owned.get(dir) ?? []), f])
  }

  const configs = projectFiles.filter((f) => CONFIG_FILE.test(f.path)).map((f) => ({ path: f.path, values: readConfig(f) }))
  const projects: Project[] = []
  for (const [dir, own] of [...owned].sort((a, b) => a[0].localeCompare(b[0]))) {
    const root = roots.get(dir)
    const folder = dir ? baseOf(dir) : repositoryName
    // `services/orders/app` is the orders service; `src`, `app`, … say nothing.
    const generic = /^(src|app|source|code|python|java)$/i.test(folder)
    const name = generic ? (root?.artifact && !/^(app|src)$/i.test(root.artifact) ? root.artifact : dirOf(dir) ? baseOf(dirOf(dir)) : repositoryName) : folder
    const config = configs.filter((c) => isUnder(c.path, dir) && dirs.find((d) => isUnder(c.path, d)) === (root ? dir : undefined)).flatMap((c) => c.values)
    const setting = (key: string) => config.find((c) => c.key === key)?.value
    const base = {
      dir,
      dependencies: root?.dependencies ?? new Set<string>(),
      ...(root ? { definedBy: root.definedBy } : {}),
      dockerfile: root?.docker ?? false,
      config,
      contextPath: (setting('server.servlet.context-path') ?? setting('spring.webflux.base-path') ?? '').replace(/\/$/, ''),
    }
    const make = (id: string, projectName: string, projectFacts: FileFacts[], extraNames: string[]): Project => {
      const starts = projectFacts.map((f) => ({ file: f.path, line: entryOf(f) })).filter((e): e is { file: string; line: number } => e.line !== undefined)
      starts.sort((a, b) => a.file.split('/').length - b.file.split('/').length)
      const counts = new Map<string, number>()
      for (const f of projectFacts) counts.set(f.language, (counts.get(f.language) ?? 0) + 1)
      const ports = projectFacts.flatMap((f) => f.calls.filter((c) => /(^|\.)(run|run_app|listen|add_insecure_port)$/.test(c.callee)).flatMap((c) => c.ports))
      return {
        ...base, id, name: projectName, files: projectFacts,
        aliases: new Set([projectName, ...extraNames].map(normalizeName)),
        language: [...counts].sort((a, b) => b[1] - a[1])[0]![0],
        ports: [...ports, Number(setting('server.port'))].filter((p) => p > 0),
        gateway: readGatewayRoutes(config),
        ...(starts[0] ? { entry: starts[0] } : {}),
      }
    }
    // Several runnable web apps side by side: one project each, sharing the helpers they import.
    const apps = own.filter((f) => f.language === 'python' && f.bindings.some((b) => !b.in && b.from && APP_CONSTRUCTOR.test(b.from) && !/Celery$/.test(b.from)) && f.calls.some((c) => /(^|\.)run$/.test(c.callee)))
    if (apps.length > 1) {
      for (const app of apps) {
        const appName = baseOf(app.path).replace(/\.py$/, '')
        projects.push(make(app.path, /^(app|main|server)$/.test(appName) ? baseOf(dirOf(app.path)) : appName, importClosure(app, own.filter((f) => f === app || !apps.includes(f))), []))
      }
    } else projects.push(make(dir || '.', name, own, [folder, ...(root?.artifact ? [root.artifact] : []), ...(setting('spring.application.name') ? [setting('spring.application.name')!] : [])]))
  }

  // Spring Cloud Config keeps other services' settings: `shared/orders.yml` belongs to orders.
  for (const { path, values } of configs) {
    const name = normalizeName(baseOf(path).replace(/\.\w+$/, ''))
    const target = projects.find((p) => p.aliases.has(name) && !isUnder(path, p.dir || '\0'))
    if (!target) continue
    for (const holder of projects) {
      if (holder === target || !holder.config.some((c) => c.file === path)) continue
      holder.config = holder.config.filter((c) => c.file !== path)
      holder.gateway = readGatewayRoutes(holder.config)
    }
    target.config.push(...values)
    target.gateway = readGatewayRoutes(target.config)
    target.contextPath ||= (values.find((v) => v.key === 'server.servlet.context-path')?.value ?? '').replace(/\/$/, '')
    target.ports.push(...values.filter((v) => v.key === 'server.port').map((v) => Number(v.value)).filter((p) => p > 0))
  }
  return projects
}
