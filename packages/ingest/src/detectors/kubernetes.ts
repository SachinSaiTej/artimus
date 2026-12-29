/**
 * Kubernetes manifest detector (plain YAML; Helm templates and Kustomize overlays
 * are out of scope and reported as notes).
 *
 *  - Workloads (Deployment, StatefulSet, DaemonSet, ReplicaSet, Job, CronJob, Pod)
 *    become components, typed from the main container image or the name.
 *  - Services map DNS names to workloads by label selector; LoadBalancer /
 *    NodePort services and Ingress backends mark workloads as public.
 *  - An Ingress becomes a load balancer in front of its backends.
 *  - HorizontalPodAutoscaler minReplicas sets replicas.
 *  - Connections come from container env values that name a Service.
 */
import { isMap, isSeq, LineCounter, parseAllDocuments, type Document, type YAMLMap } from 'yaml'
import { getComponentTypeDef } from '@artimus/aal-spec'
import { describeCron } from '../code/timing'
import { classify } from '../rules'
import { firstLabel, hostsInSetting } from '../hosts'
import { emptyDetections, type DetectedComponent, type Detections, type Detector, type SourceFile } from '../types'

const YAML_FILE = /\.ya?ml$/i
const COMPOSE_FILE = /(^|\/)(docker-)?compose(\.[\w-]+)?\.ya?ml$/i
const WORKLOAD_KINDS = new Set(['Deployment', 'StatefulSet', 'DaemonSet', 'ReplicaSet', 'Job', 'CronJob', 'Pod'])

type Plain = Record<string, unknown>

interface Resource {
  kind: string
  name: string
  namespace: string
  body: Plain
  file: string
  line: number
}

interface Workload extends Resource {
  key: string
  labels: Record<string, string>
  containers: Plain[]
}

const str = (v: unknown): string | undefined => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : undefined)
const obj = (v: unknown): Plain => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Plain) : {})
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])

function readResources(file: SourceFile, notes: string[]): Resource[] {
  if (/(^|\/)kustomization\.ya?ml$/i.test(file.path)) {
    notes.push(`${file.path}: Kustomize overlay; not rendered (run \`kustomize build\` and ingest the output)`)
    return []
  }
  if (/\{\{.*\}\}/.test(file.text)) {
    if (/^\s*(apiVersion|kind):/m.test(file.text)) {
      notes.push(`${file.path}: looks like a Helm template; skipped (run \`helm template\` and ingest the output)`)
    }
    return []
  }
  const lines = new LineCounter()
  let docs: Document.Parsed[]
  try {
    docs = parseAllDocuments(file.text, { lineCounter: lines }) as Document.Parsed[]
  } catch {
    return []
  }
  if (!Array.isArray(docs)) return []
  const out: Resource[] = []
  for (const doc of docs) {
    if (doc.errors.length > 0 || !isMap(doc.contents)) continue
    const root = doc.contents as YAMLMap
    const body = obj(doc.toJS())
    const line = lines.linePos(root.range?.[0] ?? 0).line
    const push = (item: Plain, itemLine: number) => {
      const kind = str(item.kind)
      const meta = obj(item.metadata)
      const name = str(meta.name)
      if (!kind || !name || !str(item.apiVersion)) return
      out.push({ kind, name, namespace: str(meta.namespace) ?? 'default', body: item, file: file.path, line: itemLine })
    }
    if (str(body.kind) === 'List') {
      const items = root.get('items', true)
      arr(body.items).forEach((item, i) => {
        const node = isSeq(items) ? items.items[i] : undefined
        const range = (node as { range?: [number, number, number] } | undefined)?.range
        const itemLine = range ? lines.linePos(range[0]).line : line
        push(obj(item), itemLine)
      })
    } else push(body, line)
  }
  return out
}

function podSpec(resource: Resource): Plain {
  const spec = obj(resource.body.spec)
  if (resource.kind === 'Pod') return spec
  if (resource.kind === 'CronJob') return obj(obj(obj(obj(spec.jobTemplate).spec).template).spec)
  return obj(obj(spec.template).spec)
}

function podLabels(resource: Resource): Record<string, string> {
  const spec = obj(resource.body.spec)
  const meta =
    resource.kind === 'Pod'
      ? obj(resource.body.metadata)
      : resource.kind === 'CronJob'
        ? obj(obj(obj(obj(spec.jobTemplate).spec).template).metadata)
        : obj(obj(spec.template).metadata)
  const labels: Record<string, string> = {}
  for (const [k, v] of Object.entries(obj(meta.labels))) {
    const s = str(v)
    if (s !== undefined) labels[k] = s
  }
  return labels
}

function selects(selector: Plain, labels: Record<string, string>): boolean {
  const entries = Object.entries(selector)
  return entries.length > 0 && entries.every(([k, v]) => labels[k] === str(v))
}

function asyncTarget(type: string): boolean {
  const behavior = getComponentTypeDef(type)?.simulationBehavior
  return behavior === 'queue' || behavior === 'stream'
}

function detectAll(files: SourceFile[]): Detections {
  const out = emptyDetections()
  const resources = files.flatMap((f) => readResources(f, out.notes))
  const workloads: Workload[] = resources
    .filter((r) => WORKLOAD_KINDS.has(r.kind))
    .map((r) => ({
      ...r,
      key: `k8s:${r.file}#${r.namespace}/${r.kind}/${r.name}`,
      labels: podLabels(r),
      containers: arr(podSpec(r).containers).map(obj),
    }))

  const workloadByName = new Map(workloads.map((w) => [`${w.namespace}/${w.kind}/${w.name}`, w]))
  const publicKeys = new Set<string>()
  // DNS name (service, service.namespace, …) → workloads behind it.
  const byHost = new Map<string, Workload[]>()
  const addHost = (host: string, targets: Workload[]) => {
    if (targets.length === 0) return
    byHost.set(host.toLowerCase(), [...(byHost.get(host.toLowerCase()) ?? []), ...targets])
  }
  const serviceTargets = new Map<string, Workload[]>() // namespace/service → workloads

  for (const svc of resources.filter((r) => r.kind === 'Service')) {
    const spec = obj(svc.body.spec)
    const selector = obj(spec.selector)
    const targets = workloads.filter((w) => w.namespace === svc.namespace && selects(selector, w.labels))
    serviceTargets.set(`${svc.namespace}/${svc.name}`, targets)
    addHost(svc.name, targets)
    addHost(`${svc.name}.${svc.namespace}`, targets)
    addHost(`${svc.name}.${svc.namespace}.svc`, targets)
    addHost(`${svc.name}.${svc.namespace}.svc.cluster.local`, targets)
    if (str(spec.type) === 'LoadBalancer' || str(spec.type) === 'NodePort') for (const t of targets) publicKeys.add(t.key)
  }

  // HPA minReplicas wins over spec.replicas (it is what actually runs at rest).
  const hpaReplicas = new Map<string, number>()
  for (const hpa of resources.filter((r) => r.kind === 'HorizontalPodAutoscaler')) {
    const spec = obj(hpa.body.spec)
    const ref = obj(spec.scaleTargetRef)
    const target = workloadByName.get(`${hpa.namespace}/${str(ref.kind)}/${str(ref.name)}`)
    const min = Number(spec.minReplicas ?? 1)
    if (target && Number.isFinite(min) && min >= 1) hpaReplicas.set(target.key, Math.floor(min))
  }

  for (const w of workloads) {
    const main = w.containers[0] ?? {}
    const image = str(main.image)
    let { type, confidence, evidence } = classify({ image, name: w.name })
    if (type === 'service' && w.kind === 'CronJob') ({ type, confidence, evidence } = { type: 'scheduler', confidence: 0.7, evidence: 'CronJob' })
    if (type === 'service' && w.kind === 'Job') ({ type, confidence, evidence } = { type: 'worker', confidence: 0.7, evidence: 'Job' })
    const specReplicas = Number(obj(w.body.spec).replicas)
    const replicas = hpaReplicas.get(w.key) ?? (Number.isFinite(specReplicas) && specReplicas >= 1 ? Math.floor(specReplicas) : undefined)
    const hosts = [...serviceTargets].filter(([, targets]) => targets.includes(w)).map(([name]) => name.slice(name.indexOf('/') + 1).toLowerCase()).filter((h) => h !== w.name.toLowerCase())
    const schedule = w.kind === 'CronJob' ? str(obj(w.body.spec).schedule) : undefined
    const component: DetectedComponent = {
      key: w.key,
      name: w.name,
      type,
      source: { file: w.file, line: w.line, detector: 'kubernetes', confidence, evidence: `${w.kind}; ${evidence}` },
      ...(image ? { provider: image } : {}),
      ...(replicas ? { replicas } : {}),
      public: publicKeys.has(w.key),
      ...(hosts.length ? { hosts } : {}),
      ...(schedule ? { schedules: [{ name: w.name, timing: describeCron(schedule) }] } : {}),
    }
    out.components.push(component)
  }

  // Ingress → a load balancer in front of its backends.
  for (const ing of resources.filter((r) => r.kind === 'Ingress')) {
    const spec = obj(ing.body.spec)
    const backendNames = new Set<string>()
    const collect = (backend: Plain) => {
      const name = str(obj(backend.service).name) ?? str(backend.serviceName)
      if (name) backendNames.add(name)
    }
    collect(obj(spec.defaultBackend))
    for (const rule of arr(spec.rules).map(obj)) for (const p of arr(obj(rule.http).paths).map(obj)) collect(obj(p.backend))
    const key = `k8s:${ing.file}#${ing.namespace}/Ingress/${ing.name}`
    out.components.push({
      key,
      name: ing.name,
      type: 'load_balancer',
      source: { file: ing.file, line: ing.line, detector: 'kubernetes', confidence: 0.9, evidence: 'Ingress' },
      public: true,
    })
    for (const name of [...backendNames].sort()) {
      for (const target of serviceTargets.get(`${ing.namespace}/${name}`) ?? []) {
        out.connections.push({
          fromKey: key,
          toKey: target.key,
          type: 'synchronous',
          protocol: 'HTTP',
          source: { file: ing.file, line: ing.line, detector: 'kubernetes', confidence: 0.9, evidence: `Ingress backend service ${name}` },
        })
      }
    }
  }

  const typeByKey = new Map(out.components.map((c) => [c.key, c.type]))
  const seen = new Set<string>()
  const unresolved = new Set<string>()
  for (const w of workloads) {
    for (const container of w.containers) {
      for (const env of arr(container.env).map(obj)) {
        const name = str(env.name)
        const value = str(env.value)
        if (!name || value === undefined) continue
        for (const ref of hostsInSetting(name, value)) {
          const targets = (byHost.get(ref.host) ?? byHost.get(`${firstLabel(ref.host)}.${w.namespace}`) ?? []).filter((t) => t.key !== w.key)
          if (targets.length === 0) {
            if (ref.form !== 'bare' && /_(ADDR|HOST|URL|ENDPOINT|SERVICE)/i.test(name)) unresolved.add(`${w.name} → ${ref.host} (${name})`)
            continue
          }
          for (const target of targets) {
            const id = `${w.key}>${target.key}`
            if (seen.has(id)) continue
            seen.add(id)
            out.connections.push({
              fromKey: w.key,
              toKey: target.key,
              type: asyncTarget(typeByKey.get(target.key) ?? 'service') ? 'asynchronous' : 'synchronous',
              ...(ref.scheme ? { protocol: ref.scheme } : {}),
              source: { file: w.file, line: w.line, detector: 'kubernetes', confidence: 0.75, evidence: `env ${name} references Service host "${ref.host}"` },
            })
          }
        }
      }
    }
  }
  for (const u of [...unresolved].sort()) out.notes.push(`unresolved host: ${u}; no Service with that name was found`)
  return out
}

export const kubernetesDetector: Detector = {
  name: 'kubernetes',
  matches: (path) => YAML_FILE.test(path) && !COMPOSE_FILE.test(path) && !path.startsWith('.github/'),
  detect: detectAll,
}
