/**
 * docker-compose detector. Each service becomes a component typed by the image
 * rule table (or its name when built from source). Connections come from
 * `depends_on` and from environment values that reference another service's
 * hostname. Values are inspected, never stored.
 */
import { posix } from 'node:path'
import { isMap, isScalar, isSeq, LineCounter, parseDocument, type Node, type YAMLMap } from 'yaml'
import { getComponentTypeDef } from '@artimus/aal-spec'
import { classify } from '../rules'
import { firstLabel, hostsInSetting } from '../hosts'
import { emptyDetections, type DetectedComponent, type Detections, type Detector, type SourceFile } from '../types'

const COMPOSE_FILE = /(^|\/)(docker-)?compose(\.[\w-]+)?\.ya?ml$/i

function lineOf(node: Node | null | undefined, lines: LineCounter): number {
  const offset = node?.range?.[0]
  return offset === undefined ? 1 : lines.linePos(offset).line
}

function scalarString(node: unknown): string | undefined {
  if (isScalar(node) && (typeof node.value === 'string' || typeof node.value === 'number')) return String(node.value)
  return undefined
}

/** `environment:` as a list (`KEY=value`) or a map (`KEY: value`) → [name, value, node]. */
function environmentEntries(env: unknown): { name: string; value: string; node: Node }[] {
  const out: { name: string; value: string; node: Node }[] = []
  if (isSeq(env)) {
    for (const item of env.items) {
      const raw = scalarString(item)
      if (!raw) continue
      const eq = raw.indexOf('=')
      if (eq > 0) out.push({ name: raw.slice(0, eq), value: raw.slice(eq + 1), node: item as Node })
    }
  } else if (isMap(env)) {
    for (const pair of env.items) {
      const name = scalarString(pair.key)
      const value = scalarString(pair.value)
      if (name && value) out.push({ name, value, node: (pair.value ?? pair.key) as Node })
    }
  }
  return out
}

/** `depends_on:` as a list or a map (`db: {condition: …}`) → [service, node]. */
function dependsOnEntries(dependsOn: unknown): { service: string; node: Node }[] {
  if (isSeq(dependsOn)) {
    return dependsOn.items.flatMap((item) => {
      const s = scalarString(item)
      return s ? [{ service: s, node: item as Node }] : []
    })
  }
  if (isMap(dependsOn)) {
    return dependsOn.items.flatMap((pair) => {
      const s = scalarString(pair.key)
      return s ? [{ service: s, node: pair.key as Node }] : []
    })
  }
  return []
}

function asyncTarget(type: string): boolean {
  const behavior = getComponentTypeDef(type)?.simulationBehavior
  return behavior === 'queue' || behavior === 'stream'
}

function detectFile(file: SourceFile, out: Detections): void {
  const lines = new LineCounter()
  const doc = parseDocument(file.text, { lineCounter: lines, uniqueKeys: false })
  if (doc.errors.length > 0) {
    out.notes.push(`${file.path}: not valid YAML (${doc.errors[0]!.message.split('\n')[0]}); skipped`)
    return
  }
  const services = doc.get('services', true)
  if (!isMap(services)) return

  const keyOf = (service: string) => `compose:${file.path}#${service}`
  const byHost = new Map<string, string>() // hostname / alias → service
  const components: DetectedComponent[] = []
  const definitions: { name: string; body: YAMLMap; line: number }[] = []

  for (const pair of services.items) {
    const name = scalarString(pair.key)
    if (!name || !isMap(pair.value)) continue
    const body = pair.value
    definitions.push({ name, body, line: lineOf(pair.key as Node, lines) })
    byHost.set(name.toLowerCase(), name)
    for (const alias of ['container_name', 'hostname']) {
      const v = scalarString(body.get(alias, true))
      if (v) byHost.set(v.toLowerCase(), name)
    }
    const networks = body.get('networks', true)
    if (isMap(networks)) {
      for (const net of networks.items) {
        const aliases = isMap(net.value) ? net.value.get('aliases', true) : undefined
        if (isSeq(aliases)) for (const a of aliases.items) {
          const v = scalarString(a)
          if (v) byHost.set(v.toLowerCase(), name)
        }
      }
    }
  }

  for (const { name, body, line } of definitions) {
    const image = scalarString(body.get('image', true))
    const { type, confidence, evidence } = classify({ image, name })
    const deploy = body.get('deploy', true)
    const replicasRaw = isMap(deploy) ? scalarString(deploy.get('replicas', true)) : undefined
    const replicas = replicasRaw && /^\d+$/.test(replicasRaw) ? Math.max(1, Number(replicasRaw)) : undefined
    const ports = body.get('ports', true)
    const build = body.get('build', true)
    const context = scalarString(build) ?? (isMap(build) ? (scalarString(build.get('context', true)) ?? '.') : undefined)
    // `context: .` with `dockerfile: backend/Dockerfile` builds the backend folder.
    const dockerfile = isMap(build) ? scalarString(build.get('dockerfile', true)) : undefined
    const buildDir = context === undefined ? undefined : dockerfile?.includes('/') && !dockerfile.startsWith('/') ? posix.join(context, posix.dirname(dockerfile)) : context
    const hosts = [...byHost].filter(([host, service]) => service === name && host !== name.toLowerCase()).map(([host]) => host)
    components.push({
      key: keyOf(name),
      name,
      type,
      source: { file: file.path, line, detector: 'compose', confidence, evidence },
      ...(image ? { provider: image } : {}),
      ...(replicas ? { replicas } : {}),
      public: isSeq(ports) && ports.items.length > 0,
      ...(hosts.length ? { hosts } : {}),
      ...(buildDir !== undefined && !/^[a-z]+:|\$/i.test(buildDir) ? { build: posix.normalize(posix.join(posix.dirname(file.path), buildDir)).replace(/^\.$|\/$/g, '') } : {}),
    })
  }
  out.components.push(...components)
  const typeOf = new Map(components.map((c) => [c.name, c.type]))

  const seen = new Set<string>()
  const connect = (from: string, to: string, line: number, confidence: number, evidence: string, protocol?: string) => {
    if (from === to || !typeOf.has(to)) return
    const id = `${from}->${to}`
    if (seen.has(id)) return
    seen.add(id)
    out.connections.push({
      fromKey: keyOf(from),
      toKey: keyOf(to),
      type: asyncTarget(typeOf.get(to)!) ? 'asynchronous' : 'synchronous',
      ...(protocol ? { protocol } : {}),
      source: { file: file.path, line, detector: 'compose', confidence, evidence },
    })
  }

  for (const { name, body } of definitions) {
    for (const dep of dependsOnEntries(body.get('depends_on', true))) {
      if (!typeOf.has(dep.service)) {
        out.notes.push(`${file.path}: ${name} depends on unknown service "${dep.service}"`)
        continue
      }
      connect(name, dep.service, lineOf(dep.node, lines), 0.8, `depends_on: ${dep.service}`)
    }
    for (const env of environmentEntries(body.get('environment', true))) {
      for (const ref of hostsInSetting(env.name, env.value)) {
        const target = byHost.get(ref.host) ?? byHost.get(firstLabel(ref.host))
        if (!target && ref.form === 'url' && !ref.host.includes('.') && ref.host !== 'localhost') {
          const component = components.find((c) => c.name === name)!
          if (!component.peers?.includes(ref.host)) component.peers = [...(component.peers ?? []), ref.host]
        }
        if (target) connect(name, target, lineOf(env.node, lines), 0.7, `environment ${env.name} references host "${target}"`, ref.scheme)
      }
    }
  }
}

export const composeDetector: Detector = {
  name: 'compose',
  matches: (path) => COMPOSE_FILE.test(path),
  detect: (files) => {
    const out = emptyDetections()
    for (const file of files) {
      if (/\.override\./i.test(file.path)) {
        out.notes.push(`${file.path}: compose override file; skipped (its base file is ingested)`)
        continue
      }
      if (/[._-]tests?\./i.test(posix.basename(file.path))) {
        out.notes.push(`${file.path}: compose file for tests; skipped`)
        continue
      }
      detectFile(file, out)
    }
    return out
  },
}
