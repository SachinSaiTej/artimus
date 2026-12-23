/**
 * Pure constructors for new entities, shared by every producer of commands
 * (editor, ingestion, AI). IDs are always supplied by the caller so results are
 * deterministic and reproducible.
 */
import { getComponentTypeDef } from './catalogue'
import type { AalComponent, Position } from './types'

/** Offset applied to a duplicated component so it doesn't sit exactly on its source. */
export const DUPLICATE_OFFSET = 36

/** "Service", "Service 2", "Service 3", … so new components never collide on name. */
export function uniqueName(base: string, existing: Iterable<string>): string {
  const taken = new Set(existing)
  if (!taken.has(base)) return base
  let n = 2
  while (taken.has(`${base} ${n}`)) n += 1
  return `${base} ${n}`
}

/** New component of a catalogue type, with the type's label (made unique) and default config. */
export function createComponent(
  type: string,
  position: Position,
  id: string,
  existingNames: Iterable<string>,
): AalComponent {
  const def = getComponentTypeDef(type)
  return {
    id,
    type,
    name: uniqueName(def?.label ?? type, existingNames),
    position: { ...position },
    config: { ...(def?.defaultConfig ?? {}) },
    metadata: {},
  }
}

/** Copy of a component under a new id, with a unique name and a small position offset. */
export function duplicateComponent(
  source: AalComponent,
  id: string,
  existingNames: Iterable<string>,
): AalComponent {
  return {
    ...source,
    id,
    name: uniqueName(source.name, existingNames),
    position: { x: source.position.x + DUPLICATE_OFFSET, y: source.position.y + DUPLICATE_OFFSET },
    config: { ...source.config },
    metadata: { ...source.metadata },
  }
}
