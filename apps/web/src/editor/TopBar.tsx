/** Editor top bar: system identity + save state. */
import { Save, Boxes } from 'lucide-react'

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

export function TopBar({
  systemName,
  saveState,
  onSave,
}: {
  systemName: string
  saveState: SaveState
  onSave: () => void
}) {
  const canSave = saveState === 'dirty' || saveState === 'error'
  return (
    <header
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        height: 52,
        flexShrink: 0,
        padding: '0 16px',
        borderBottom: '1px solid var(--color-line)',
        background: 'var(--color-background)',
      }}
    >
      <Boxes size={18} color="var(--color-accent)" />
      <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--color-foreground)' }}>
        {systemName}
      </span>
      <span style={{ fontSize: 12, color: 'var(--color-subtle)' }}>· Artimus Editor</span>

      <div style={{ flex: 1 }} />

      <span style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12 }}>
        <span
          style={{
            width: 7,
            height: 7,
            borderRadius: '50%',
            background: STATUS_COLOR[saveState],
          }}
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
