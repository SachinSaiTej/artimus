import type { ShapeDefinition, ShapeSize } from './types'

/**
 * The Shape Registry — how the renderer resolves an architecture component type
 * to a concrete React renderer *without any switch statement*. Adding support
 * for a new component is a single `registerShape(...)` call; the rest of the
 * system (adapter, model, parser) is untouched.
 */
const registry = new Map<string, ShapeDefinition>()
let fallback: ShapeDefinition | undefined

export function registerShape(definition: ShapeDefinition): void {
  registry.set(definition.type, definition)
}

/**
 * The renderer used when a node's `type` has no registered shape. Guarantees
 * `resolveShape` is total, so unknown/future types degrade gracefully instead
 * of crashing the canvas.
 */
export function registerFallbackShape(definition: ShapeDefinition): void {
  fallback = definition
}

export function resolveShape(type: string): ShapeDefinition {
  const definition = registry.get(type) ?? fallback
  if (!definition) {
    throw new Error(
      `No shape registered for type "${type}" and no fallback shape configured. ` +
        'Call registerFallbackShape() during renderer setup.',
    )
  }
  return definition
}

export function getShapeDefinition(type: string): ShapeDefinition | undefined {
  return registry.get(type)
}

export function getRegisteredShapes(): ShapeDefinition[] {
  return [...registry.values()]
}

/** Effective default size for a type, falling back to the fallback shape's size. */
export function getDefaultSize(type: string): ShapeSize {
  return resolveShape(type).defaultSize
}
