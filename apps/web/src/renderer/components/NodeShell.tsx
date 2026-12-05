import type { LucideIcon } from 'lucide-react'
import type { NodeStatus } from '@/types'
import { cn } from '@/lib/utils'
import type { ArchitectureShapeProps } from '../types'

/**
 * The shared presentational shell used by most architecture shapes. Individual
 * shape components compose this with their own icon/accent/label rather than
 * duplicating card markup — composition over duplication. A shape that needs a
 * genuinely different silhouette (e.g. DatabaseShape's cylinder) simply doesn't
 * use this and renders its own visual; the registry treats both uniformly.
 *
 * Root is `pointer-events-none` so the rendering backend receives pointer
 * events for drag/select; interaction state arrives via props, not CSS :hover.
 */
export interface NodeShellProps extends ArchitectureShapeProps {
  icon: LucideIcon
  accent: string
  kindLabel: string
}

const STATUS_COLOR: Record<NodeStatus, string> = {
  healthy: '#22c55e',
  degraded: '#f59e0b',
  down: '#ef4444',
  planned: '#64748b',
}

export function NodeShell({
  node,
  selected,
  hovered,
  icon: Icon,
  accent,
  kindLabel,
}: NodeShellProps) {
  const status = node.metadata?.status
  const subtitle = node.metadata?.technology ?? kindLabel

  return (
    <div
      className={cn(
        'pointer-events-none relative flex h-full w-full select-none items-center gap-3',
        'rounded-[10px] border bg-[var(--color-surface)] px-3.5 py-2.5',
        'transition-[border-color,box-shadow,background-color] duration-150',
        hovered
          ? 'border-[var(--color-line-strong)] bg-[var(--color-surface-hover)]'
          : 'border-[var(--color-line)]',
      )}
      style={{
        boxShadow: selected
          ? `0 0 0 1.5px ${accent}, 0 8px 24px -12px rgba(0,0,0,0.6)`
          : '0 1px 2px rgba(0,0,0,0.4)',
        borderLeft: `3px solid ${accent}`,
      }}
    >
      <div
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md"
        style={{
          backgroundColor: `color-mix(in srgb, ${accent} 16%, transparent)`,
          color: accent,
        }}
      >
        <Icon size={18} strokeWidth={2} aria-hidden />
      </div>

      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium leading-tight text-[var(--color-foreground)]">
          {node.label}
        </div>
        <div className="truncate text-xs leading-tight text-[var(--color-muted)]">
          {subtitle}
        </div>
      </div>

      {status ? (
        <span
          className="absolute right-2 top-2 h-2 w-2 rounded-full"
          style={{ backgroundColor: STATUS_COLOR[status] }}
          title={`status: ${status}`}
        />
      ) : null}
    </div>
  )
}
