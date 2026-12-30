/**
 * Regions and zones on the canvas: boxes that components are dragged into. The
 * document says what is in a place; these functions turn moved boxes and
 * components into the commands that keep it that way. Pure.
 */
import { placements, placesOf, regionOf, type AalCommand, type AalDocument, type AalGroup, type AalPlace, type PlaceKind } from '@artimus/aal-spec'
import type { ComponentNode } from './aal-mapping'

/** Palette payloads that are a box, not a component. */
export const PLACE_ITEMS: { type: string; kind: PlaceKind; label: string; keywords: string }[] = [
  { type: 'place:region', kind: 'region', label: 'Region', keywords: 'location data centre aws gcp azure disaster' },
  { type: 'place:zone', kind: 'zone', label: 'Zone', keywords: 'availability zone az data centre' },
]
export const placeKindOf = (type: string): PlaceKind | undefined => PLACE_ITEMS.find((i) => i.type === type)?.kind

export const PLACE_SIZE: Record<PlaceKind, { width: number; height: number }> = {
  region: { width: 620, height: 380 },
  zone: { width: 270, height: 250 },
}

export function newPlace(doc: AalDocument, kind: PlaceKind, id: string, position: { x: number; y: number }): AalGroup {
  const taken = new Set(doc.groups.map((g) => g.name))
  const label = kind === 'region' ? 'Region' : 'Zone'
  let n = 1
  while (taken.has(`${label} ${n}`)) n++
  return { id, name: `${label} ${n}`, kind, componentIds: [], position, size: { ...PLACE_SIZE[kind] }, metadata: {} }
}

interface Box {
  x: number
  y: number
  width: number
  height: number
}

const boxOf = (n: ComponentNode): Box => ({
  ...n.position,
  width: n.width ?? n.measured?.width ?? 200,
  height: n.height ?? n.measured?.height ?? 56,
})
const holds = (box: Box, inner: Box) => {
  const x = inner.x + inner.width / 2
  const y = inner.y + inner.height / 2
  return x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height
}

/** The box a node stands in: the smallest one, zones before regions. A zone only stands in regions, and a region in nothing. */
export function standsIn(node: ComponentNode, nodes: readonly ComponentNode[]): string | null {
  const kind = node.data.place?.kind
  if (kind === 'region') return null
  const box = boxOf(node)
  const around = nodes
    .filter((n) => n.data.place && n.id !== node.id && (kind !== 'zone' || n.data.place.kind === 'region') && holds(boxOf(n), box))
    .sort((a, b) => Number(a.data.place!.kind === 'region') - Number(b.data.place!.kind === 'region') || boxOf(a).width * boxOf(a).height - boxOf(b).width * boxOf(b).height)
  return around[0]?.id ?? null
}

/** Everything that moves along when a box is dragged: what stands in it, and in the zones inside it. */
export function contentsOf(id: string, nodes: readonly ComponentNode[]): Set<string> {
  const inside = new Set<string>()
  const zones = new Set([id])
  for (const n of nodes) if (n.data.place && standsIn(n, nodes) === id) zones.add(n.id)
  for (const n of nodes) {
    const box = standsIn(n, nodes)
    if (n.id !== id && box !== null && zones.has(box)) inside.add(n.id)
  }
  return inside
}

/** What changes in the document after nodes were dragged or resized from `before` to `after`. */
export function placeCommands(doc: AalDocument, before: readonly ComponentNode[], after: readonly ComponentNode[]): AalCommand[] {
  const places = placesOf(doc)
  if (places.length === 0) return []
  const where = placements(doc)
  const old = new Map(before.map((n) => [n.id, n]))
  const commands: AalCommand[] = []
  for (const node of after) {
    const previous = old.get(node.id)
    const box = standsIn(node, after)
    if (previous && standsIn(previous, before) === box) continue
    if (node.data.place) {
      if (node.data.place.kind === 'zone') commands.push({ op: 'updateGroup', id: node.id, patch: { parentId: box } })
      continue
    }
    const current = where.get(node.id) ?? []
    if (box !== null && current.length > 0) {
      // Runs there already, or in several zones of this region: where it is drawn does not matter.
      if (current.some((p) => p.id === box)) continue
      if (current.length > 1 && current.some((p) => regionOf(p, places) === box)) continue
    }
    if (box === null && current.length === 0) continue
    commands.push({ op: 'placeComponent', id: node.id, groupIds: box === null ? [] : [box] })
  }
  return commands
}

/** Places after ticking or unticking one. A zone is more exact than its region, so they are never both ticked. */
export function togglePlace(places: readonly AalPlace[], current: readonly string[], id: string): string[] {
  if (current.includes(id)) return current.filter((c) => c !== id)
  const place = places.find((p) => p.id === id)!
  const region = regionOf(place, places)
  const clashes = new Set(place.kind === 'zone' ? [region] : places.filter((p) => p.id !== id && regionOf(p, places) === id).map((p) => p.id))
  return [...current.filter((c) => !clashes.has(c)), id]
}

/** Says where a component runs when the box it is drawn in does not. */
export function withPlaceBadges(nodes: ComponentNode[], doc: AalDocument): ComponentNode[] {
  if (!nodes.some((n) => n.data.place)) return nodes
  const where = placements(doc)
  return nodes.map((node) => {
    const places = where.get(node.id)
    if (node.data.place || !places || places.length === 0) return node
    if (places.length === 1 && standsIn(node, nodes) === places[0]!.id) return node
    const names = places.map((p) => p.name)
    const kinds = new Set(places.map((p) => p.kind))
    const label = places.length === 1 ? names[0]! : `${places.length} ${kinds.size > 1 ? 'places' : kinds.has('zone') ? 'zones' : 'regions'}`
    return { ...node, data: { ...node.data, runsIn: { label, names } } }
  })
}

/** For auto-layout: a component stays in the box it is drawn in when it runs there, or else goes to one that holds all its copies. */
export function layoutBoxes(doc: AalDocument, nodes: readonly ComponentNode[]): { id: string; parentId?: string; componentIds: string[] }[] {
  const places = placesOf(doc)
  const members = new Map<string, string[]>()
  for (const [id, where] of placements(doc)) {
    const regions = new Set(where.map((p) => regionOf(p, places)))
    const node = nodes.find((n) => n.id === id)
    const drawnIn = node && standsIn(node, nodes)
    const box = where.some((p) => p.id === drawnIn) ? drawnIn : where.length === 1 ? where[0]!.id : regions.size === 1 ? [...regions][0] : null
    if (box) members.set(box, [...(members.get(box) ?? []), id])
  }
  return places.map((p) => {
    const region = p.kind === 'zone' ? regionOf(p, places) : null
    return { id: p.id, ...(region ? { parentId: region } : {}), componentIds: members.get(p.id) ?? [] }
  })
}
