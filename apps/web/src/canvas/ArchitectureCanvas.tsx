import { useMemo } from 'react'
import { Canvas, type CanvasEvents } from '@/canvas-adapter'
import { useArchitectureStore } from '@/store'

/**
 * Application-facing canvas boundary. This is the only place that touches the
 * rendering backend (via the adapter's public seam) and it wires backend events
 * to store actions. The rest of the app renders <ArchitectureCanvas /> and knows
 * nothing about how — or by what library — the architecture is drawn.
 */
export function ArchitectureCanvas({ className }: { className?: string }) {
  const model = useArchitectureStore((s) => s.architecture)
  const revision = useArchitectureStore((s) => s.revision)
  const setNodePosition = useArchitectureStore((s) => s.setNodePosition)
  const setSelection = useArchitectureStore((s) => s.setSelection)

  const events = useMemo<CanvasEvents>(
    () => ({
      onNodeMove: (id, x, y) => setNodePosition(id, x, y),
      onSelectionChange: (selection) => setSelection(selection),
    }),
    [setNodePosition, setSelection],
  )

  return (
    <Canvas
      model={model}
      revision={revision}
      events={events}
      className={className}
    />
  )
}
