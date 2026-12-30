import type { CodeCall, CodeService } from '@artimus/aal-spec'

/** The same code map with other component names: detection keys become ids, fresh ids become kept ones. */
export function mapCodeComponents(services: readonly CodeService[], translate: (component: string) => string | undefined): CodeService[] {
  const reachOf = ({ reach, ...call }: CodeCall): CodeCall => {
    const component = reach && translate(reach.component)
    if (!reach || !component) return call
    const next = reach.next?.flatMap((n) => {
      const other = translate(n.component)
      return other ? [{ ...n, component: other }] : []
    })
    return { ...call, reach: { component, label: reach.label, ...(reach.async ? { async: true } : {}), ...(next?.length ? { next } : {}) } }
  }
  return services.flatMap((service) => {
    const components = service.components.flatMap((c) => translate(c) ?? [])
    if (components.length === 0) return []
    return [{ ...service, components, units: service.units.map((u) => ({ ...u, methods: u.methods.map((m) => ({ ...m, calls: m.calls.map(reachOf) })) })) }]
  })
}
