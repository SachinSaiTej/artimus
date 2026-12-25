import { describe, it, expect } from 'vitest'
import { kubernetesDetector } from '../src/detectors/kubernetes'

const detect = (text: string, path = 'k8s/app.yaml') => kubernetesDetector.detect([{ path, text }])
const edges = (d: ReturnType<typeof detect>) =>
  d.connections.map((c) => `${c.fromKey.split('/').pop()}->${c.toKey.split('/').pop()}:${c.type}`).sort()
const byName = (d: ReturnType<typeof detect>) => Object.fromEntries(d.components.map((c) => [c.name, c]))

const APP = `apiVersion: apps/v1
kind: Deployment
metadata:
  name: api
  namespace: shop
spec:
  replicas: 2
  selector: {matchLabels: {app: api}}
  template:
    metadata: {labels: {app: api}}
    spec:
      containers:
      - name: api
        image: acme/api:1.2
        env:
        - name: DATABASE_URL
          value: postgres://u:topsecret@orders-db.shop.svc.cluster.local:5432/orders
        - name: EVENTS_BROKERS
          value: events:9092
        - name: PAYMENTS_ADDR
          value: payments.billing:443
        - name: SECRET_FROM_REF
          valueFrom: {secretKeyRef: {name: s, key: k}}
---
apiVersion: v1
kind: Service
metadata: {name: api, namespace: shop}
spec:
  type: LoadBalancer
  selector: {app: api}
---
apiVersion: apps/v1
kind: StatefulSet
metadata: {name: postgres, namespace: shop}
spec:
  selector: {matchLabels: {app: pg}}
  template:
    metadata: {labels: {app: pg}}
    spec:
      containers: [{name: pg, image: "postgres:16"}]
---
apiVersion: v1
kind: Service
metadata: {name: orders-db, namespace: shop}
spec: {selector: {app: pg}}
---
apiVersion: apps/v1
kind: Deployment
metadata: {name: kafka, namespace: shop}
spec:
  template:
    metadata: {labels: {app: kafka}}
    spec: {containers: [{name: k, image: "bitnami/kafka:3"}]}
---
apiVersion: v1
kind: Service
metadata: {name: events, namespace: shop}
spec: {selector: {app: kafka}}
---
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata: {name: api, namespace: shop}
spec:
  scaleTargetRef: {apiVersion: apps/v1, kind: Deployment, name: api}
  minReplicas: 3
  maxReplicas: 10
`

describe('kubernetesDetector', () => {
  it('matches YAML files except compose files and CI workflows', () => {
    expect(kubernetesDetector.matches('deploy/app.yaml')).toBe(true)
    expect(kubernetesDetector.matches('docker-compose.yml')).toBe(false)
    expect(kubernetesDetector.matches('.github/workflows/ci.yml')).toBe(false)
  })

  it('maps workloads, resolves Service DNS names, and types connections', () => {
    const d = detect(APP)
    const c = byName(d)
    expect(c.api).toMatchObject({ type: 'service', replicas: 3, public: true, key: 'k8s:k8s/app.yaml#shop/Deployment/api' })
    expect(c.postgres!.type).toBe('relational_database')
    expect(c.kafka!.type).toBe('event_stream')
    expect(c.api!.source).toMatchObject({ detector: 'kubernetes', line: 1 })
    expect(c.postgres!.source.line).toBe(32)
    expect(edges(d)).toEqual(['api->kafka:asynchronous', 'api->postgres:synchronous'])
    expect(d.notes).toEqual(['unresolved host: api → payments.billing (PAYMENTS_ADDR); no Service with that name was found'])
    expect(JSON.stringify(d)).not.toContain('topsecret')
  })

  it('turns an Ingress into a public load balancer in front of its backends', () => {
    const d = detect(`${APP}---
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata: {name: web, namespace: shop}
spec:
  rules:
  - http:
      paths:
      - path: /
        pathType: Prefix
        backend: {service: {name: api, port: {number: 80}}}
`)
    expect(byName(d).web).toMatchObject({ type: 'load_balancer', public: true })
    expect(edges(d)).toContain('web->api:synchronous')
  })

  it('types CronJobs and Jobs, reads List documents, and ignores non-Kubernetes YAML', () => {
    const d = detect(`apiVersion: v1
kind: List
items:
- apiVersion: batch/v1
  kind: CronJob
  metadata: {name: nightly-report}
  spec:
    schedule: "0 2 * * *"
    jobTemplate:
      spec:
        template:
          spec: {containers: [{name: r, image: acme/report}]}
- apiVersion: batch/v1
  kind: Job
  metadata: {name: migrate}
  spec:
    template:
      spec: {containers: [{name: m, image: acme/migrate}]}
`)
    expect(byName(d)['nightly-report']!.type).toBe('scheduler')
    expect(byName(d).migrate!.type).toBe('worker')
    expect(byName(d).migrate!.source.line).toBe(13)
    expect(detect('name: CI\non: push\njobs: {}\n').components).toHaveLength(0)
  })

  it('matches a Service only when every selector label matches', () => {
    const d = detect(`apiVersion: apps/v1
kind: Deployment
metadata: {name: web}
spec:
  template:
    metadata: {labels: {app: shop, tier: web}}
    spec: {containers: [{name: w, image: acme/web, env: [{name: API_HOST, value: api}]}]}
---
apiVersion: apps/v1
kind: Deployment
metadata: {name: api}
spec:
  template:
    metadata: {labels: {app: shop, tier: api}}
    spec: {containers: [{name: a, image: acme/api}]}
---
apiVersion: batch/v1
kind: Job
metadata: {name: batch}
spec:
  template:
    metadata: {labels: {app: shop, tier: batch}}
    spec: {containers: [{name: b, image: acme/batch, env: [{name: API_HOST, value: api}]}]}
---
apiVersion: v1
kind: Service
metadata: {name: api}
spec: {selector: {app: shop, tier: api}}
`)
    // A loose match on app=shop alone would also route "api" to web and batch.
    expect(edges(d)).toEqual(['batch->api:synchronous', 'web->api:synchronous'])
  })

  it('reports Helm templates and Kustomize overlays instead of guessing', () => {
    expect(detect('apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: {{ .Release.Name }}\n', 'chart/templates/d.yaml').notes[0]).toContain('Helm template')
    expect(detect('resources: [a.yaml]\n', 'overlays/prod/kustomization.yaml').notes[0]).toContain('Kustomize')
  })
})
