/**
 * Standby copies: a component that runs in one region can have a copy waiting in another.
 * It takes over when no copy is left at home, after `switchSeconds`, and has everything
 * except what was written in the last `lagSeconds`.
 *
 * Only a lost zone or region makes it switch. A `component_outage` is the component
 * itself failing, for example through a bad release, and that is the same everywhere.
 */
import { getComponentTypeDef, placements, placesOf, regionOf, type AalComponent, type AalDocument, type AalPlace } from '@artimus/aal-spec'
import type { Fault } from './faults'
import { copiesLeft, copiesOf, lostPlaces } from './placement'

export const STANDBY_DEFAULTS = { switchSeconds: 60, lagSeconds: 5 } as const

export interface Standby {
  region: AalPlace
  switchSeconds: number
  lagSeconds: number
}

/** The usable standby copy of a component: in an existing region where it does not run already. */
export function standbyOf(component: AalComponent, home: readonly AalPlace[], places: readonly AalPlace[]): Standby | null {
  const { standby } = component.config
  if (!standby || home.length === 0) return null
  const region = places.find((p) => p.id === standby.regionId && p.kind === 'region')
  if (!region || home.some((p) => regionOf(p, places) === region.id)) return null
  return {
    region,
    switchSeconds: standby.switchSeconds ?? STANDBY_DEFAULTS.switchSeconds,
    lagSeconds: standby.lagSeconds ?? STANDBY_DEFAULTS.lagSeconds,
  }
}

/** Components with no copy left at home, and the standby copy that can replace them. */
export function withoutCopies(doc: AalDocument, lost: ReadonlySet<string>): { component: AalComponent; home: AalPlace[]; standby: Standby | null }[] {
  if (lost.size === 0) return []
  const places = placesOf(doc)
  const where = placements(doc)
  return doc.components.flatMap((component) => {
    const home = where.get(component.id) ?? []
    // Autoscaling starts copies in the places that are left.
    const scales = component.config.autoscaling && typeof component.config.capacityRps === 'number'
    const gone = home.length > 0 && (scales ? home.every((p) => lost.has(p.id)) : copiesLeft(copiesOf(component), home, lost) === 0)
    if (!gone) return []
    const standby = standbyOf(component, home, places)
    return [{ component, home, standby: standby && !lost.has(standby.region.id) ? standby : null }]
  })
}

/** The document with components running only in the given region: componentId → regionId. */
export function movedTo(doc: AalDocument, moves: ReadonlyMap<string, string>): AalDocument {
  if (moves.size === 0) return doc
  return {
    ...doc,
    groups: doc.groups.map((g) => {
      if (!g.kind) return g
      const stay = g.componentIds.filter((id) => !moves.has(id))
      const arrive = [...moves].filter(([, regionId]) => regionId === g.id).map(([id]) => id)
      return { ...g, componentIds: [...stay, ...arrive] }
    }),
  }
}

export interface Recovery {
  componentId: string
  name: string
  /** Null: no standby copy that still runs, so it is down until its region is back. */
  standby: { regionId: string; regionName: string; switchSeconds: number } | null
  /** Seconds of the latest data that are lost. Only for components that keep data, and only when they switch. */
  lostDataSeconds: number | null
}

const KEEPS_DATA = new Set(['datastore', 'queue', 'stream'])
const NOT_RUN = new Set(['source', 'group'])

/** What losing these zones and regions means for each component that loses all its copies. */
export function recoveryOf(doc: AalDocument, faults: readonly Fault[]): Recovery[] {
  return withoutCopies(doc, lostPlaces(doc, faults)).flatMap(({ component, standby }) => {
    const behavior = getComponentTypeDef(component.type)?.simulationBehavior ?? ''
    if (NOT_RUN.has(behavior)) return []
    return [{
      componentId: component.id,
      name: component.name,
      standby: standby && { regionId: standby.region.id, regionName: standby.region.name, switchSeconds: standby.switchSeconds },
      lostDataSeconds: standby && KEEPS_DATA.has(behavior) ? standby.lagSeconds : null,
    }]
  })
}
