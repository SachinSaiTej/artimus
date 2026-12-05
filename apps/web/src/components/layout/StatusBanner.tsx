import { CircleAlert, TriangleAlert } from 'lucide-react'
import { useArchitectureStore } from '@/store'

/**
 * Non-blocking surfacing of parser output: fatal load errors (nothing rendered)
 * and non-fatal warnings (e.g. dangling edges). Hidden when the model is clean.
 */
export function StatusBanner() {
  const error = useArchitectureStore((s) => s.loadError)
  const warnings = useArchitectureStore((s) => s.warnings)

  if (error) {
    return (
      <div className="flex items-start gap-2 border-b border-red-500/30 bg-red-500/10 px-4 py-2 text-xs text-red-300">
        <CircleAlert size={14} className="mt-0.5 shrink-0" aria-hidden />
        <div>
          <span className="font-medium">{error.message}</span>
          {error.issues.length > 0 ? (
            <span className="text-red-300/80">
              {' '}
              {error.issues[0]?.path}: {error.issues[0]?.message}
              {error.issues.length > 1 ? ` (+${error.issues.length - 1} more)` : ''}
            </span>
          ) : null}
        </div>
      </div>
    )
  }

  if (warnings.length > 0) {
    return (
      <div className="flex items-center gap-2 border-b border-amber-500/25 bg-amber-500/10 px-4 py-2 text-xs text-amber-300">
        <TriangleAlert size={14} className="shrink-0" aria-hidden />
        <span>
          {warnings.length} warning{warnings.length > 1 ? 's' : ''} —{' '}
          {warnings[0]?.message}
        </span>
      </div>
    )
  }

  return null
}
