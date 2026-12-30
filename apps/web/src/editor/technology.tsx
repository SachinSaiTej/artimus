/**
 * What a component really is, on the diagram: its product, and the name and logo of the
 * cloud service it runs as. Logos are the clouds' own architecture icons, used as their
 * owners allow: unchanged, and with the service's name next to them (public/clouds/NOTICE.md).
 * Products such as Kafka or PostgreSQL do not allow it, so they keep the icon of their type.
 */
import { CLOUD_NAMES, technologies, type AalDocument, type Cloud, type ComponentTechnology } from '@artimus/aal-spec'
import type { Recovery } from '@artimus/simulation-engine'
import type { LucideIcon } from 'lucide-react'
import type { ComponentNode } from './aal-mapping'

/** Services their cloud publishes no icon for. */
export const WITHOUT_LOGO: ReadonlySet<string> = new Set(['gcp/kafka'])

export const logoUrl = (serviceId: string): string => `${import.meta.env.BASE_URL}clouds/${serviceId}.svg`

export function logoOf(services: readonly { id: string }[]): string | undefined {
  const service = services.find((s) => !WITHOUT_LOGO.has(s.id))
  return service && logoUrl(service.id)
}

/** The square with a service's logo, or with the icon of the type. */
export function TypeIcon({ logo, icon: Icon, accent, size = 30 }: { logo?: string; icon: LucideIcon; accent: string; size?: number }) {
  return (
    <span style={{ display: 'grid', placeItems: 'center', width: size, height: size, borderRadius: size > 28 ? 7 : 6, background: logo ? '#fff' : `color-mix(in srgb, ${accent} ${size > 28 ? 16 : 15}%, transparent)`, color: accent, flexShrink: 0 }}>
      {logo ? <img src={logo} alt="" draggable={false} style={{ width: size - 6, height: size - 6 }} /> : <Icon size={size > 28 ? 17 : 15} strokeWidth={2} />}
    </span>
  )
}

export function withTechnology(nodes: ComponentNode[], known: ReadonlyMap<string, ComponentTechnology>): ComponentNode[] {
  return nodes.map((node) => {
    const technology = known.get(node.id)
    if (!technology?.label) return node
    const logo = logoOf(technology.services)
    return { ...node, data: { ...node.data, technology: { label: technology.label, ...(logo ? { logo } : {}) } } }
  })
}

/** After a region is lost, says where the standby copies run now. */
export function withRecovery(nodes: ComponentNode[], recoveries: readonly Recovery[]): ComponentNode[] {
  const now = new Map(recoveries.flatMap((r) => (r.standby ? [[r.componentId, r.standby.regionName] as const] : [])))
  if (now.size === 0) return nodes
  return nodes.map((node) => {
    const region = now.get(node.id)
    return region === undefined ? node : { ...node, data: { ...node.data, runsIn: { label: `now in ${region}`, names: [region] } } }
  })
}

/** What to know about a product on the clouds it runs on. */
export function cloudNote({ product, without }: ComponentTechnology): string | null {
  if (!product?.def || without.length === 0) return null
  const clouds = without.map((c) => CLOUD_NAMES[c]).join(' and ')
  return product.def.cloud
    ? `Only ${CLOUD_NAMES[product.def.cloud]} has this, but here it runs on ${clouds}.`
    : `${clouds} ${without.length > 1 ? 'have' : 'has'} no service of ${without.length > 1 ? 'their' : 'its'} own for it. You would run it yourself, or buy it from its maker.`
}

/** The clouds other than AWS that a design uses: prices are AWS prices for them too. */
export function otherClouds(doc: AalDocument): string[] {
  const used = new Set<Cloud>()
  for (const { services, without } of technologies(doc).values()) for (const c of [...services.map((s) => s.cloud), ...without]) used.add(c)
  if (doc.cloud) used.add(doc.cloud)
  used.delete('aws')
  return [...used].map((c) => CLOUD_NAMES[c])
}
