/**
 * Regions and zones: groups with a `kind`. A component belongs to every place whose
 * `componentIds` names it. In a zone, its copies are lost with the zone; directly in
 * a region, only with the region; in no place, never.
 */
import type { AalDocument, AalGroup, AalNetwork, PlaceKind } from './types'

export type AalPlace = AalGroup & { kind: PlaceKind }

export const NETWORK_DEFAULTS: Required<AalNetwork> = { betweenZonesMs: 1, betweenRegionsMs: 60 }

export function placesOf(doc: AalDocument): AalPlace[] {
  return doc.groups.filter((g): g is AalPlace => g.kind !== undefined)
}

/** The region a place is in: itself for a region, null for a zone on its own. */
export function regionOf(place: AalPlace, places: readonly AalPlace[]): string | null {
  if (place.kind === 'region') return place.id
  return places.find((p) => p.id === place.parentId && p.kind === 'region')?.id ?? null
}

/**
 * componentId → where its copies run. Being in a zone is more exact than being in
 * that zone's region, so the region is left out then.
 */
export function placements(doc: AalDocument): Map<string, AalPlace[]> {
  const places = placesOf(doc)
  const out = new Map<string, AalPlace[]>()
  for (const place of places) for (const id of new Set(place.componentIds)) out.set(id, [...(out.get(id) ?? []), place])
  for (const [id, list] of out) {
    const zoned = new Set(list.filter((p) => p.kind === 'zone').map((p) => regionOf(p, places)))
    if (zoned.size > 0) out.set(id, list.filter((p) => p.kind === 'zone' || !zoned.has(p.id)))
  }
  return out
}
