/** API paths and the code map of a fresh read, with the ids translated to the components of another document. */
import { CODE_MAP_VERSION, readCodeMap, readFlows, type AalDocument, type AalFlow, type CodeService } from '@artimus/aal-spec'
import { mapCodeComponents } from './code-components'

export interface CodeMetadata {
  flows?: AalFlow[]
  codeMap?: { version: typeof CODE_MAP_VERSION; services: CodeService[] }
}

export function codeMetadata(fresh: AalDocument, translate: (id: string) => string | undefined): CodeMetadata {
  const flows = readFlows(fresh).flatMap((flow) => {
    const entry = translate(flow.entry)
    if (!entry) return []
    const steps = flow.steps.flatMap((s) => {
      const from = translate(s.from)
      const to = translate(s.to)
      return from && to ? [{ ...s, from, to }] : []
    })
    const { handler, ...rest } = flow
    const component = handler && translate(handler.component)
    return [{ ...rest, entry, steps, ...(component ? { handler: { ...handler, component } } : {}) }]
  })
  const services = mapCodeComponents(readCodeMap(fresh), translate)
  return { ...(flows.length ? { flows } : {}), ...(services.length ? { codeMap: { version: CODE_MAP_VERSION, services } } : {}) }
}
