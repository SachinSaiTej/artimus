import { Database } from 'lucide-react'
import type { ArchitectureShapeComponent } from '../types'

/**
 * A bespoke renderer, not a NodeShell card — the classic database "cylinder"
 * silhouette. Its existence proves the registry supports heterogeneous
 * renderers: some types share the card shell, others render entirely custom
 * visuals, and the adapter treats them identically.
 */
const ACCENT = '#10b981'

export const DatabaseShape: ArchitectureShapeComponent = ({
  node,
  selected,
  hovered,
}) => {
  const status = node.metadata?.status
  const subtitle = node.metadata?.technology ?? 'Database'
  const strokeOpacity = hovered ? 0.9 : 0.55

  return (
    <div className="pointer-events-none relative h-full w-full select-none">
      <svg
        viewBox="0 0 180 96"
        preserveAspectRatio="none"
        className="absolute inset-0 h-full w-full"
        style={{ filter: selected ? `drop-shadow(0 0 6px ${ACCENT})` : undefined }}
      >
        <path
          d="M4,16 A86,12 0 0 1 176,16 L176,80 A86,12 0 0 1 4,80 Z"
          fill="var(--color-surface)"
          stroke={ACCENT}
          strokeOpacity={strokeOpacity}
          strokeWidth={1.5}
        />
        <ellipse
          cx="90"
          cy="16"
          rx="86"
          ry="12"
          fill="color-mix(in srgb, #10b981 12%, var(--color-surface))"
          stroke={ACCENT}
          strokeOpacity={strokeOpacity}
          strokeWidth={1.5}
        />
      </svg>

      <div className="absolute inset-0 flex flex-col items-center justify-center gap-0.5 px-3 pt-3">
        <Database size={16} color={ACCENT} strokeWidth={2} aria-hidden />
        <div className="max-w-full truncate text-sm font-medium leading-tight text-[var(--color-foreground)]">
          {node.label}
        </div>
        <div className="max-w-full truncate text-xs leading-tight text-[var(--color-muted)]">
          {subtitle}
        </div>
      </div>

      {status ? (
        <span
          className="absolute right-3 top-2 h-2 w-2 rounded-full"
          style={{
            backgroundColor:
              status === 'healthy'
                ? '#22c55e'
                : status === 'degraded'
                  ? '#f59e0b'
                  : status === 'down'
                    ? '#ef4444'
                    : '#64748b',
          }}
          title={`status: ${status}`}
        />
      ) : null}
    </div>
  )
}
