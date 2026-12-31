/** What the editor says when a design could not be saved. */
import { useEffect, useRef, useState } from 'react'

export function ConflictDialog({ name, savedAt, onLoadNewer, onKeepMine, onClose }: { name: string; savedAt: string; onLoadNewer: () => void; onKeepMine: () => Promise<void>; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  const keepMine = () => {
    setBusy(true)
    void onKeepMine()
  }
  return (
    <dialog ref={ref} aria-label="Changed somewhere else" onCancel={(e) => { e.preventDefault(); if (!busy) onClose() }} style={{ width: 460, maxWidth: 'calc(100vw - 40px)', margin: 'auto', padding: 20, boxSizing: 'border-box', borderRadius: 12, border: '1px solid var(--color-line-strong)', background: 'var(--color-elevated)', color: 'var(--color-foreground)', fontFamily: 'var(--font-sans)' }}>
      <h2 style={{ margin: 0, fontSize: 15 }}>“{name}” was changed somewhere else</h2>
      <p style={text}>It was saved on another computer or in another tab on {new Date(savedAt).toLocaleString()}, after you opened it here. Your changes are not saved yet, and nothing was overwritten.</p>
      <div style={{ display: 'grid', gap: 8, marginTop: 16 }}>
        <button type="button" autoFocus disabled={busy} onClick={keepMine} style={{ ...button, background: 'var(--color-accent)', color: 'var(--color-accent-foreground)' }}>Keep mine as a copy</button>
        <button type="button" disabled={busy} onClick={onLoadNewer} style={button}>Load the newer one, and lose my changes</button>
        <button type="button" disabled={busy} onClick={onClose} style={{ ...button, border: 0, background: 'transparent', color: 'var(--color-muted)' }}>Decide later</button>
      </div>
    </dialog>
  )
}

export function SaveProblem({ message, onLeave, onDismiss }: { message: string; onLeave: () => void; onDismiss: () => void }) {
  return (
    <div role="alert" style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '8px 14px', background: 'rgba(248,113,113,.1)', borderBottom: '1px solid var(--color-line)', color: '#f87171', fontSize: 12.5 }}>
      <span style={{ flex: 1 }}><strong>{message}</strong> Your work is still on screen: save again, or keep it as a file with Export.</span>
      <button type="button" onClick={onLeave} style={link}>Leave without saving</button>
      <button type="button" onClick={onDismiss} style={link}>Close</button>
    </div>
  )
}

const text: React.CSSProperties = { margin: '10px 0 0', fontSize: 13, lineHeight: 1.5, color: 'var(--color-muted)' }
const button: React.CSSProperties = { padding: '9px 14px', borderRadius: 8, border: '1px solid var(--color-line)', background: 'var(--color-surface)', color: 'var(--color-foreground)', fontFamily: 'var(--font-sans)', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }
const link: React.CSSProperties = { flexShrink: 0, padding: 0, border: 0, background: 'transparent', color: 'inherit', fontFamily: 'var(--font-sans)', fontSize: 12.5, fontWeight: 600, textDecoration: 'underline', cursor: 'pointer' }
