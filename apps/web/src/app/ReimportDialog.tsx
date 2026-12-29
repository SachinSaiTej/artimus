/** Asked when an imported service is already in the project. */
import { useEffect, useState } from 'react'

export function ReimportDialog({ names, onUpdate, onKeepBoth, onCancel }: { names: string[]; onUpdate: () => void; onKeepBoth: () => void; onCancel: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onCancel])
  // Stays open until the work is stored, and takes one answer only.
  const [busy, setBusy] = useState(false)
  const answer = (go: () => void) => () => {
    setBusy(true)
    go()
  }
  const one = names.length === 1
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 50, display: 'grid', placeItems: 'center', background: 'rgba(0,0,0,.55)' }}>
      <div role="dialog" aria-modal="true" aria-label="Already in this project" style={{ width: 460, maxWidth: 'calc(100vw - 40px)', boxSizing: 'border-box', padding: 20, borderRadius: 12, border: '1px solid var(--color-line-strong)', background: 'var(--color-elevated)' }}>
        <h2 style={{ margin: 0, fontSize: 15 }}>{one ? `${names[0]} is already in this project` : `${names.length} of these are already in this project`}</h2>
        {!one && <p style={{ margin: '8px 0 0', fontSize: 12.5, color: 'var(--color-muted)' }}>{names.join(', ')}</p>}
        <p style={{ margin: '10px 0 18px', fontSize: 13, lineHeight: 1.5, color: 'var(--color-muted)' }}>
          Updating takes a snapshot first and keeps your names, positions, settings, and anything you added. Parts that are gone from the code are marked STALE, not deleted.
        </p>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button type="button" disabled={busy} onClick={onCancel} style={button}>Cancel</button>
          <button type="button" disabled={busy} onClick={answer(onKeepBoth)} style={button}>Keep both</button>
          <button type="button" autoFocus disabled={busy} onClick={answer(onUpdate)} style={{ ...button, background: 'var(--color-accent)', color: 'var(--color-accent-foreground)' }}>{busy ? 'Working…' : one ? 'Update it' : 'Update them'}</button>
        </div>
      </div>
    </div>
  )
}

const button: React.CSSProperties = { padding: '8px 14px', borderRadius: 8, border: '1px solid var(--color-line)', background: 'var(--color-surface)', color: 'var(--color-foreground)', fontFamily: 'var(--font-sans)', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }
