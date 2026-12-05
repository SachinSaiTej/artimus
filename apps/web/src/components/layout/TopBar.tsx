import { Boxes } from 'lucide-react'
import { useArchitectureStore } from '@/store'

/** Minimal top bar: product mark, architecture name, and model counts. */
export function TopBar() {
  const architecture = useArchitectureStore((s) => s.architecture)
  const name = architecture.metadata?.name ?? 'Untitled Architecture'
  const version = architecture.metadata?.version

  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b border-[var(--color-line)] bg-[var(--color-background)] px-4">
      <div className="flex items-center gap-3">
        <div className="flex h-8 w-8 items-center justify-center rounded-md bg-[var(--color-accent-muted)] text-[var(--color-accent)]">
          <Boxes size={18} strokeWidth={2} aria-hidden />
        </div>
        <div className="leading-tight">
          <div className="text-sm font-semibold text-[var(--color-foreground)]">
            {name}
          </div>
          <div className="text-xs text-[var(--color-subtle)]">
            Architecture Canvas{version ? ` · v${version}` : ''}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-4 text-xs text-[var(--color-muted)]">
        <span>
          <span className="font-medium text-[var(--color-foreground)]">
            {architecture.nodes.length}
          </span>{' '}
          nodes
        </span>
        <span>
          <span className="font-medium text-[var(--color-foreground)]">
            {architecture.edges.length}
          </span>{' '}
          edges
        </span>
      </div>
    </header>
  )
}
