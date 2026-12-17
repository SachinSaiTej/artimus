/** Editor top bar: breadcrumb back to dashboard + architecture identity + save state. */
import { Save, ChevronLeft, Boxes, CircleAlert, AlertTriangle, CheckCircle2 } from 'lucide-react'

export type SaveState = 'idle' | 'dirty' | 'saving' | 'saved' | 'error'

const STATUS_LABEL: Record<SaveState, string> = {
  idle: 'Up to date',
  dirty: 'Unsaved changes',
  saving: 'Saving…',
  saved: 'Saved',
  error: 'Save failed',
}

const STATUS_COLOR: Record<SaveState, string> = {
  idle: 'var(--color-subtle)',
  dirty: '#fbbf24',
  saving: 'var(--color-muted)',
  saved: '#34d399',
  error: '#f87171',
}

export function EditorTopBar({
  archName,
  systemName,
  saveState,
  errorCount,
  warningCount,
  onSave,
  onBack,
}: {
  archName: string
  systemName: string
  saveState: SaveState
  errorCount: number
  warningCount: number
  onSave: () => void
  onBack: () => void
}) {
  const canSave = saveState === 'dirty' || saveState === 'error'
  return (
    <header
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        height: 52,
        flexShrink: 0,
        padding: '0 14px',
        borderBottom: '1px solid var(--color-line)',
        background: 'var(--color-background)',
      }}
    >
      <button
        type="button"
        onClick={onBack}
        title="Back to all projects"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 4,
          padding: '6px 10px 6px 7px',
          borderRadius: 8,
          border: '1px solid var(--color-line)',
          background: 'var(--color-surface)',
          color: 'var(--color-muted)',
          fontSize: 12.5,
          cursor: 'pointer',
        }}
      >
        <ChevronLeft size={15} />
        Projects
      </button>

      <Boxes size={16} color="var(--color-accent)" />
      <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--color-foreground)' }}>
        {archName}
      </span>
      {systemName && (
        <span style={{ fontSize: 12, color: 'var(--color-subtle)' }}>· {systemName}</span>
      )}

      <div style={{ flex: 1 }} />

      <ValidationBadge errorCount={errorCount} warningCount={warningCount} />

      <span style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12 }}>
        <span
          style={{ width: 7, height: 7, borderRadius: '50%', background: STATUS_COLOR[saveState] }}
        />
        <span style={{ color: STATUS_COLOR[saveState] }}>{STATUS_LABEL[saveState]}</span>
      </span>

      <button
        type="button"
        onClick={onSave}
        disabled={!canSave}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 7,
          padding: '7px 14px',
          borderRadius: 8,
          border: '1px solid var(--color-line)',
          background: canSave ? 'var(--color-accent)' : 'var(--color-surface)',
          color: canSave ? 'var(--color-accent-foreground)' : 'var(--color-subtle)',
          fontSize: 12.5,
          fontWeight: 600,
          cursor: canSave ? 'pointer' : 'default',
        }}
      >
        <Save size={15} />
        Save
      </button>
    </header>
  )
}

function ValidationBadge({
  errorCount,
  warningCount,
}: {
  errorCount: number
  warningCount: number
}) {
  const style: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: 5,
    padding: '5px 9px',
    borderRadius: 7,
    border: '1px solid var(--color-line)',
    background: 'var(--color-surface)',
    fontSize: 12,
  }
  if (errorCount > 0) {
    return (
      <span style={{ ...style, color: '#f87171' }}>
        <CircleAlert size={14} /> {errorCount} {errorCount === 1 ? 'error' : 'errors'}
        {warningCount > 0 && (
          <span style={{ color: '#fbbf24', marginLeft: 4 }}>· {warningCount}⚠</span>
        )}
      </span>
    )
  }
  if (warningCount > 0) {
    return (
      <span style={{ ...style, color: '#fbbf24' }}>
        <AlertTriangle size={14} /> {warningCount} {warningCount === 1 ? 'warning' : 'warnings'}
      </span>
    )
  }
  return (
    <span style={{ ...style, color: '#34d399' }}>
      <CheckCircle2 size={14} /> Valid
    </span>
  )
}
