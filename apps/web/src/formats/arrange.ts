import type { AalDocument } from '@artimus/aal-spec'
import { documentToGraph } from '../editor/aal-mapping'
import { layoutBoxes } from '../editor/places'

/** Positions for a design that came without any. ELK loads on first use. */
export async function arrange(doc: AalDocument): Promise<AalDocument> {
  const { computeLayoutWithBoxes } = await import('@artimus/layout')
  const { positions, boxes } = await computeLayoutWithBoxes(doc, layoutBoxes(doc, documentToGraph(doc).nodes))
  return {
    ...doc,
    components: doc.components.map((c) => ({ ...c, position: positions[c.id] ?? c.position })),
    groups: doc.groups.map((g) => ({ ...g, ...boxes[g.id] })),
  }
}
