import type { AalDocument, AalGroup } from '@artimus/aal-spec'

const POSITIONS: Record<string, { x: number; y: number }> = {
  users: { x: 0, y: 200 },
  'order-service-timers': { x: 310, y: 100 },
  'order-service': { x: 310, y: 200 },
  'order-db': { x: 680, y: 200 },
  'catalog-service': { x: 1020, y: 100 },
  kafka: { x: 1020, y: 200 },
}

const region = (id: string, name: string, y: number, height: number, componentIds: string[]): AalGroup => ({ id, name, kind: 'region', componentIds, position: { x: 270, y }, size: { width: 680, height }, metadata: {} })

/** order-service with everything of its own in one region, and a second region that is still empty. */
export const inTwoRegions = (doc: AalDocument): AalDocument => ({
  ...doc,
  components: doc.components.map((c) => ({ ...c, position: POSITIONS[c.id] ?? c.position })),
  groups: [region('region-1', 'Region 1', 40, 260, ['order-service', 'order-db', 'order-service-timers']), region('region-2', 'Region 2', 340, 200, [])],
})
