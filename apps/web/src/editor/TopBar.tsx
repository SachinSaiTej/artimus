/** Editor top bar: breadcrumb back to dashboard + architecture identity + save state. */
import { Save, ChevronLeft, Boxes } from 'lucide-react'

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
  onSave,
  onBack,
}: {
  archName: string
  systemName: string
  saveState: SaveState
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
