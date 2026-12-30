/**
 * Monthly cost estimate. For comparing designs, not for predicting a bill.
 *
 * Two kinds of price (documented in SIMULATION_MODEL.md):
 *  - Running all the time: instances × a monthly price. Capacity is the component's
 *    total, so instances = the larger of `replicas` and capacity ÷ what one instance
 *    is assumed to handle (the catalogue's default capacity).
 *  - By request: monthly requests × a price per million. The simulated rate is taken
 *    as the peak; the monthly average is assumed to be a third of it.
 * A standby copy in another region costs as much again as what runs all the time.
 * With autoscaling, the copies needed at that average rate are paid for.
 * Storage size and data transfer are not included.
 */
import { getComponentTypeDef, type AalComponent, type AalDocument, type AalWorkload } from '@artimus/aal-spec'
import { autoscalingOf, settledCopies } from './autoscaling'
import { simulateWorkload } from './simulate'

/** AWS public price list, US East (N. Virginia), on demand, rounded. */
export const PRICES_CHECKED = '2026-12-29'
export const AVERAGE_TO_PEAK = 1 / 3
const HOURS_PER_MONTH = 730
const MILLIONS_PER_MONTH_PER_RPS = (HOURS_PER_MONTH * 3600) / 1e6

export interface PriceEntry {
  /** The AWS product the price is taken from. */
  product: string
  source: string
  /** USD per instance per month. */
  perInstance?: number
  /** Grows by itself, so capacity does not add instances (only `replicas` does). */
  scalesItself?: boolean
  perMillionRequests?: number
  /** Serverless: USD per million requests for each millisecond of processing. */
  perMillionRequestsPerMs?: number
}

const aws = (path: string) => `https://aws.amazon.com/${path}/pricing/`

export const PRICE_TABLE: Readonly<Record<string, PriceEntry>> = {
  dns: { product: 'Route 53, one lookup per 100 requests', source: aws('route53'), perMillionRequests: 0.004 },
  load_balancer: { product: 'Application Load Balancer, 2 KB per request', source: aws('elasticloadbalancing'), perInstance: 16, scalesItself: true, perMillionRequests: 0.016 },
  api_gateway: { product: 'Fargate, 4 vCPU / 8 GB', source: aws('fargate'), perInstance: 144 },
  cdn: { product: 'CloudFront HTTPS requests', source: aws('cloudfront'), perMillionRequests: 1 },
  firewall: { product: 'Network Firewall endpoint', source: aws('network-firewall'), perInstance: 288 },
  service: { product: 'Fargate, 2 vCPU / 4 GB', source: aws('fargate'), perInstance: 72 },
  worker: { product: 'Fargate, 1 vCPU / 2 GB', source: aws('fargate'), perInstance: 36 },
  scheduler: { product: 'Fargate, 0.25 vCPU / 0.5 GB', source: aws('fargate'), perInstance: 9 },
  serverless_function: { product: 'Lambda, 512 MB', source: aws('lambda'), perMillionRequests: 0.2, perMillionRequestsPerMs: 0.00833 },
  relational_database: { product: 'RDS PostgreSQL, db.m7g.large', source: aws('rds/postgresql'), perInstance: 123 },
  nosql_database: { product: 'DocumentDB, db.r6g.large', source: aws('documentdb'), perInstance: 192 },
  cache: { product: 'ElastiCache for Redis, cache.m7g.large', source: aws('elasticache'), perInstance: 115 },
  object_storage: { product: 'S3 read requests', source: aws('s3'), perMillionRequests: 0.4 },
  search_index: { product: 'OpenSearch, m7g.large', source: aws('opensearch-service'), perInstance: 99 },
  message_queue: { product: 'Amazon MQ for RabbitMQ, mq.m7g.large', source: aws('amazon-mq'), perInstance: 200 },
  event_stream: { product: 'Amazon MSK, kafka.m7g.large', source: aws('msk'), perInstance: 149 },
}

export interface ComponentCost {
  componentId: string
  name: string
  type: string
  /** USD per month; null when there is no built-in price and none was entered. */
  monthlyUsd: number | null
  /** `free`: users and grouping boxes. `unpriced`: add a price to include it. */
  basis: 'estimate' | 'entered' | 'free' | 'unpriced'
  /** Set for components priced per instance. */
  instances?: number
  /** The instances double, because a standby copy waits in another region. */
  standby?: boolean
  /** Set for components priced by request. */
  millionRequestsPerMonth?: number
  price?: PriceEntry
}

export interface CostReport {
  monthlyUsd: number
  /** Most expensive first; free components are left out. */
  components: ComponentCost[]
  unpricedIds: string[]
}

const FREE_BEHAVIORS = new Set(['source', 'group'])

function instancesOf(component: AalComponent, price: PriceEntry): number {
  const { replicas, capacityRps } = component.config
  const wanted = typeof replicas === 'number' && replicas >= 1 ? Math.floor(replicas) : 1
  const perInstance = getComponentTypeDef(component.type)?.defaultConfig.capacityRps
  if (price.scalesItself || !perInstance || typeof capacityRps !== 'number') return wanted
  return Math.max(wanted, Math.ceil(capacityRps / perInstance))
}

function instancesAt(component: AalComponent, price: PriceEntry, averageRps: number): number {
  const scaling = autoscalingOf(component)
  if (!scaling) return instancesOf(component, price)
  const oneCopy = { ...component, config: { ...component.config, replicas: 1, capacityRps: scaling.perCopyRps } }
  return settledCopies(scaling, averageRps) * instancesOf(oneCopy, price)
}

export function componentCost(component: AalComponent, peakRps: number): ComponentCost {
  const base = { componentId: component.id, name: component.name, type: component.type }
  const entered = component.config.monthlyCostUsd
  if (typeof entered === 'number') return { ...base, monthlyUsd: entered, basis: 'entered' }

  const def = getComponentTypeDef(component.type)
  if (def && FREE_BEHAVIORS.has(def.simulationBehavior)) return { ...base, monthlyUsd: 0, basis: 'free' }
  const price = Object.hasOwn(PRICE_TABLE, component.type) ? PRICE_TABLE[component.type] : undefined
  if (!price) return { ...base, monthlyUsd: null, basis: 'unpriced' }

  const latencyMs = component.config.processingLatencyMs ?? def?.defaultConfig.processingLatencyMs ?? 0
  const perMillion = (price.perMillionRequests ?? 0) + (price.perMillionRequestsPerMs ?? 0) * latencyMs
  const millions = peakRps * AVERAGE_TO_PEAK * MILLIONS_PER_MONTH_PER_RPS
  const instances = price.perInstance === undefined ? undefined : instancesAt(component, price, peakRps * AVERAGE_TO_PEAK)
  const standby = instances !== undefined && component.config.standby !== undefined
  return {
    ...base,
    monthlyUsd: (instances ?? 0) * (standby ? 2 : 1) * (price.perInstance ?? 0) + millions * perMillion,
    basis: 'estimate',
    price,
    ...(instances !== undefined ? { instances } : {}),
    ...(standby ? { standby } : {}),
    ...(perMillion > 0 ? { millionRequestsPerMonth: millions } : {}),
  }
}

/** Cost of a design under a workload, as it runs on a normal day (no injected failures). */
export function estimateCost(doc: AalDocument, workload: AalWorkload): CostReport {
  const { components: metrics } = simulateWorkload(doc, workload)
  const loadOf = new Map(metrics.map((m) => [m.componentId, m.arrivalRateRps]))
  const costs = doc.components.map((c) => componentCost(c, loadOf.get(c.id) ?? 0))
  return {
    monthlyUsd: costs.reduce((sum, c) => sum + (c.monthlyUsd ?? 0), 0),
    components: costs.filter((c) => c.basis !== 'free').sort((a, b) => (b.monthlyUsd ?? -1) - (a.monthlyUsd ?? -1)),
    unpricedIds: costs.filter((c) => c.basis === 'unpriced').map((c) => c.componentId),
  }
}
