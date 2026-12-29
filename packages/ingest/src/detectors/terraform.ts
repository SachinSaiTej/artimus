/**
 * Terraform detector. Mapped resources (see terraform-rules.ts) become
 * components. Connections come from (1) runtime references between mapped
 * resources, e.g. a Lambda's environment naming a DynamoDB table, and (2) glue
 * resources such as listeners, target-group attachments, and API integrations,
 * resolved through aliases. Modules are not expanded; they are reported.
 */
import { describeAwsSchedule, describeCron } from '../code/timing'
import { getComponentTypeDef } from '@artimus/aal-spec'
import { literal, parseHcl, type HclBlock } from '../hcl'
import { ALIAS_SOURCES, LINK_RULES, NON_RUNTIME_ATTRIBUTES, RESOURCE_RULES, SELF_ALIAS_ATTRIBUTES } from '../terraform-rules'
import { emptyDetections, type Detections, type Detector, type SourceFile } from '../types'

interface Resource {
  address: string
  type: string
  name: string
  block: HclBlock
  file: string
}

function asyncTarget(type: string): boolean {
  const behavior = getComponentTypeDef(type)?.simulationBehavior
  return behavior === 'queue' || behavior === 'stream'
}

function refsAt(resource: Resource, paths: readonly string[]): string[] {
  return resource.block.attributes.filter((a) => paths.includes(a.path)).flatMap((a) => a.references)
}

/** `rate(5 minutes)` or a cron expression of a scheduled rule. */
function timingOf(resource: Resource): string | undefined {
  const expression = literal(resource.block.attributes.find((a) => a.path === 'schedule_expression' || a.path === 'schedule'))
  return typeof expression !== 'string' ? undefined : resource.type.startsWith('google_') ? describeCron(expression) : describeAwsSchedule(expression)
}

function detect(files: SourceFile[]): Detections {
  const out = emptyDetections()
  const resources: Resource[] = []
  const ignored = new Map<string, number>()
  for (const file of files) {
    for (const block of parseHcl(file.text)) {
      if (block.kind === 'module') {
        const source = literal(block.attributes.find((a) => a.path === 'source'))
        out.notes.push(`${file.path}:${block.line}: module "${block.labels[0]}"${source ? ` (${source})` : ''} not expanded; its resources are not included`)
        continue
      }
      if (block.kind !== 'resource' || block.labels.length < 2) continue
      const [type, name] = block.labels as [string, string]
      resources.push({ address: `${type}.${name}`, type, name, block, file: file.path })
    }
  }

  const mapped = new Map<string, Resource>()
  for (const r of resources) {
    // An event rule without a schedule only filters events; it starts nothing by itself.
    const filter = r.type === 'aws_cloudwatch_event_rule' && !r.block.attributes.some((a) => a.path === 'schedule_expression')
    if (RESOURCE_RULES[r.type] && !filter) mapped.set(r.address, r)
    else if (!LINK_RULES[r.type] && !ALIAS_SOURCES.some((a) => a.resource === r.type)) ignored.set(r.type, (ignored.get(r.type) ?? 0) + 1)
  }
  const keyOf = (r: Resource) => `tf:${r.file}#${r.address}`

  // Aliases: glue address → mapped members behind it.
  const aliases = new Map<string, Set<string>>()
  const addAlias = (alias: string, member: string) => {
    if (!aliases.has(alias)) aliases.set(alias, new Set())
    aliases.get(alias)!.add(member)
  }
  for (const source of ALIAS_SOURCES) {
    for (const r of resources.filter((x) => x.type === source.resource)) {
      const members = refsAt(r, [source.member])
      const aliasTargets = source.alias === '@self' ? [r.address] : refsAt(r, [source.alias])
      for (const alias of aliasTargets) for (const m of members) addAlias(alias, m)
    }
  }
  for (const r of mapped.values()) for (const tg of refsAt(r, SELF_ALIAS_ATTRIBUTES)) addAlias(tg, r.address)

  const resolve = (address: string, depth = 0): string[] => {
    if (mapped.has(address)) return [address]
    if (depth > 3) return []
    return [...(aliases.get(address) ?? [])].flatMap((a) => resolve(a, depth + 1))
  }

  // Components. Terraform names often repeat across types (aws_lb.web, aws_instance.web):
  // disambiguate with the short resource type.
  const nameCounts = new Map<string, number>()
  for (const r of mapped.values()) nameCounts.set(r.name, (nameCounts.get(r.name) ?? 0) + 1)
  const displayName = (r: Resource) => {
    const base = r.name.replace(/_/g, '-')
    if ((nameCounts.get(r.name) ?? 0) < 2) return base
    return `${base}-${r.type.replace(/^(aws|google|azurerm)_/, '').replace(/_/g, '-')}`
  }
  const publicAddresses = new Set<string>()
  for (const r of mapped.values()) {
    const rule = RESOURCE_RULES[r.type]!
    let replicas: number | undefined
    for (const attr of [...(rule.replicasFrom ?? []), 'count']) {
      const v = literal(r.block.attributes.find((a) => a.path === attr))
      if (typeof v === 'number' && v >= 1) {
        replicas = Math.floor(v)
        break
      }
    }
    const schedule = rule.type === 'scheduler' ? timingOf(r) : undefined
    const internal = literal(r.block.attributes.find((a) => a.path === 'internal')) === true
    const isPublic = Boolean(rule.public) && !internal
    if (isPublic) publicAddresses.add(r.address)
    out.components.push({
      key: keyOf(r),
      name: displayName(r),
      type: rule.type,
      source: { file: r.file, line: r.block.line, detector: 'terraform', confidence: 0.85, evidence: `resource ${r.type}` },
      provider: r.type,
      ...(replicas ? { replicas } : {}),
      ...(schedule ? { schedules: [{ name: displayName(r), timing: schedule }] } : {}),
      public: isPublic,
    })
  }

  const seen = new Set<string>()
  const connect = (from: string, to: string, line: number, file: string, evidence: string, forceAsync = false) => {
    if (from === to) return
    const a = mapped.get(from)
    const b = mapped.get(to)
    if (!a || !b || seen.has(`${from}>${to}`)) return
    seen.add(`${from}>${to}`)
    const targetType = RESOURCE_RULES[b.type]!.type
    out.connections.push({
      fromKey: keyOf(a),
      toKey: keyOf(b),
      type: forceAsync || asyncTarget(targetType) ? 'asynchronous' : 'synchronous',
      source: { file, line, detector: 'terraform', confidence: forceAsync ? 0.8 : 0.6, evidence },
    })
  }

  // (1) Runtime references between mapped resources.
  for (const r of mapped.values()) {
    for (const attr of r.block.attributes) {
      const leaf = attr.path.split('.').pop()!
      if (NON_RUNTIME_ATTRIBUTES.has(leaf)) continue
      for (const ref of attr.references) {
        for (const target of resolve(ref)) connect(r.address, target, attr.line, r.file, `${r.address}.${attr.path} references ${ref}`)
      }
    }
  }

  // (2) Glue resources.
  for (const r of resources) {
    const rule = LINK_RULES[r.type]
    if (!rule) continue
    const froms = refsAt(r, rule.from).flatMap((x) => resolve(x))
    const tos = refsAt(r, rule.to).flatMap((x) => resolve(x))
    for (const f of froms) for (const t of tos) connect(f, t, r.block.line, r.file, `${r.address} links ${f} → ${t}`, rule.async)
  }

  if (ignored.size > 0) {
    const summary = [...ignored.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([t, n]) => (n > 1 ? `${t} ×${n}` : t))
    out.notes.push(`ignored ${[...ignored.values()].reduce((a, b) => a + b, 0)} infrastructure-only resource(s): ${summary.join(', ')}`)
  }
  return out
}

export const terraformDetector: Detector = {
  name: 'terraform',
  matches: (path) => /\.tf$/i.test(path),
  detect,
}
