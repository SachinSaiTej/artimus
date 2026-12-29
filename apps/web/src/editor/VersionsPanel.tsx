/**
 * Snapshot / version history drawer. Capture the current architecture as a named,
 * immutable snapshot and restore any earlier one. Persistence goes through the
 * ArtimusRepository seam (createVersion / listVersions / restoreVersion); this
 * component is presentational and calls back to the editor for the actual work.
 */
import { useState } from 'react'
import { History, Camera, RotateCcw, X, GitCompare } from 'lucide-react'
import type { AalDiff } from '@artimus/aal-spec'
import { DiffView } from './DiffView'
import type { ArchitectureVersion } from '../persistence/repository'

export function VersionsPanel({
  versions,
  busy,
  onCapture,
  onRestore,
  onClose,
  compare,
  onCompare,
}: {
  versions: ArchitectureVersion[]
  busy: boolean
  onCapture: (label: string) => void
  onRestore: (versionId: string) => void
  onClose: () => void
  /** Active comparison (snapshot → current), or null. */
  compare: { versionId: string; label: string; diff: AalDiff } | null
  /** Toggle comparison with a snapshot; null closes it. */
  onCompare: (versionId: string | null) => void
}) {
  const [label, setLabel] = useState('')

  const capture = () => {
    const trimmed = label.trim()
    onCapture(trimmed || defaultLabel())
    setLabel('')
  }

  return (
    <aside
      style={{
        width: 320,
        flexShrink: 0,
        display: 'flex',
        flexDirection: 'column',
        borderLeft: '1px solid var(--color-line)',
        background: 'var(--color-background)',
        fontFamily: 'var(--font-sans)',
      }}
    >
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '12px 14px',
          borderBottom: '1px solid var(--color-line)',
        }}
      >
        <History size={16} color="var(--color-accent)" />
        <span style={{ fontSize: 13.5, fontWeight: 700 }}>Snapshots</span>
        <div style={{ flex: 1 }} />
        <button type="button" onClick={onClose} title="Close" style={iconBtn}>
          <X size={15} />
        </button>
      </header>

      <div style={{ padding: 14, borderBottom: '1px solid var(--color-line)' }}>
        <label style={{ fontSize: 11.5, color: 'var(--color-subtle)' }}>
          Capture the current state
        </label>
        <div style={{ display: 'flex', gap: 7, marginTop: 7 }}>
          <input
            value={label}
            placeholder="Snapshot label (optional)"
            onChange={(e) => setLabel(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') capture()
            }}
            style={inputStyle}
          />
          <button
            type="button"
            onClick={capture}
            disabled={busy}
            title="Save current state as a snapshot"
            style={{
              ...primaryBtn,
              opacity: busy ? 0.6 : 1,
              cursor: busy ? 'default' : 'pointer',
            }}
          >
            <Camera size={14} /> Capture
          </button>
        </div>
      </div>

      {compare && (
        <div style={{ padding: '12px 14px', borderBottom: '1px solid var(--color-line)', maxHeight: '45%', overflowY: 'auto' }}>
          <div style={{ display: 'flex', alignItems: 'center', marginBottom: 6 }}>
            <span style={{ fontSize: 12.5, fontWeight: 700 }}>Compare</span>
            <div style={{ flex: 1 }} />
            <button type="button" onClick={() => onCompare(null)} title="Close comparison" style={iconBtn}>
              <X size={14} />
            </button>
          </div>
          <DiffView diff={compare.diff} label={compare.label} />
        </div>
      )}

      <div style={{ flex: 1, overflowY: 'auto', padding: '8px 10px' }}>
        {versions.length === 0 && (
          <div style={{ padding: '16px 6px', fontSize: 12.5, color: 'var(--color-subtle)' }}>
            No snapshots yet. Capture one to create a restore point.
          </div>
        )}
        {versions.map((v) => (
          <div
            key={v.id}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '9px 10px',
              borderRadius: 8,
              border: '1px solid var(--color-line)',
              background: 'var(--color-surface)',
              marginBottom: 6,
            }}
          >
            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                style={{
                  fontSize: 12.5,
                  fontWeight: 600,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {v.label}
              </div>
              <div style={{ fontSize: 11, color: 'var(--color-subtle)' }}>
                {v.aal.components.length} components · {formatDate(v.createdAt)}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onCompare(compare?.versionId === v.id ? null : v.id)}
              title="Compare this snapshot with the current architecture"
              style={{
                ...secondaryBtn,
                ...(compare?.versionId === v.id && { background: 'var(--color-accent-muted)', color: 'var(--color-accent)' }),
              }}
            >
              <GitCompare size={13} /> Compare
            </button>
            <button
              type="button"
              onClick={() => onRestore(v.id)}
              disabled={busy}
              title="Restore this snapshot"
              style={{ ...secondaryBtn, opacity: busy ? 0.6 : 1 }}
            >
              <RotateCcw size={13} /> Restore
            </button>
          </div>
        ))}
      </div>
    </aside>
  )
}

function defaultLabel(): string {
  return `Snapshot ${new Date().toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })}`
}

function formatDate(iso: string): string {
  const d = new Date(iso)
  return (
    d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) +
    ', ' +
    d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
  )
}

const iconBtn: React.CSSProperties = {
  display: 'grid',
  placeItems: 'center',
  width: 26,
  height: 26,
  borderRadius: 6,
  border: '1px solid transparent',
  background: 'transparent',
  color: 'var(--color-muted)',
  cursor: 'pointer',
}

const inputStyle: React.CSSProperties = {
  flex: 1,
  minWidth: 0,
  padding: '7px 9px',
  borderRadius: 7,
  border: '1px solid var(--color-line)',
  background: 'var(--color-surface)',
  color: 'var(--color-foreground)',
  fontSize: 12.5,
  fontFamily: 'var(--font-sans)',
  outline: 'none',
  boxSizing: 'border-box',
}

const primaryBtn: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  padding: '7px 12px',
  borderRadius: 7,
  border: '1px solid var(--color-line)',
  background: 'var(--color-accent)',
  color: 'var(--color-accent-foreground)',
  fontSize: 12,
  fontWeight: 600,
  whiteSpace: 'nowrap',
}

const secondaryBtn: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 5,
  padding: '6px 10px',
  borderRadius: 7,
  border: '1px solid var(--color-line)',
  background: 'var(--color-surface)',
  color: 'var(--color-foreground)',
  fontSize: 11.5,
  fontWeight: 600,
  cursor: 'pointer',
  flexShrink: 0,
}
