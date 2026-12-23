/** Shown when an edit is refused by the command layer: explains why, nothing changed. */
import { CircleAlert, X } from 'lucide-react'
import type { ValidationIssue } from '@artimus/aal-spec'

export function RejectionBanner({
  issues,
  onDismiss,
}: {
  issues: ValidationIssue[]
  onDismiss: () => void
}) {
  return (
    <div
      role="alert"
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        gap: 8,
        padding: '8px 14px',
        background: 'rgba(248,113,113,.1)',
        borderBottom: '1px solid var(--color-line)',
        color: '#f87171',
        fontSize: 12.5,
      }}
    >
      <CircleAlert size={15} style={{ flexShrink: 0, marginTop: 1 }} />
      <div style={{ flex: 1 }}>
        <strong>Change not applied — it would leave the architecture invalid:</strong>{' '}
        {issues.map((issue) => issue.message).join(' ')}
      </div>
      <button
        type="button"
        onClick={onDismiss}
        title="Dismiss"
        style={{
          display: 'grid',
          placeItems: 'center',
          width: 20,
          height: 20,
          border: 'none',
          background: 'transparent',
          color: 'inherit',
          cursor: 'pointer',
        }}
      >
        <X size={14} />
      </button>
    </div>
  )
}
