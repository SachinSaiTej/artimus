import type { LucideIcon } from 'lucide-react'
import { NodeShell } from './NodeShell'
import type { ArchitectureShapeComponent } from '../types'

/**
 * Factory for the common "card" style shape. Produces a *distinct* component
 * per architecture type (each is independently importable and reusable) while
 * sharing the NodeShell presentation — DRY without a switch statement.
 */
export interface CardShapeSpec {
  icon: LucideIcon
  accent: string
  kindLabel: string
}

export function defineCardShape(spec: CardShapeSpec): ArchitectureShapeComponent {
  const CardShape: ArchitectureShapeComponent = (props) => (
    <NodeShell
      {...props}
      icon={spec.icon}
      accent={spec.accent}
      kindLabel={spec.kindLabel}
    />
  )
  CardShape.displayName = `CardShape(${spec.kindLabel})`
  return CardShape
}
