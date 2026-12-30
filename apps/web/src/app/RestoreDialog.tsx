/** Shows what a backup file holds before anything is added. */
import { useEffect, useState } from 'react'
import type { Backup, RestorePlan } from '../persistence/backup'

export function RestoreDialog({ backup, plan, onRestore, onCancel }: { backup: Backup; plan: RestorePlan; onRestore: (includeCopies: boolean) => Promise<void>; onCancel: () => void }) {
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onCancel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onCancel, busy])

  const restore = (includeCopies: boolean) => () => {
    setBusy(true)
    void onRestore(includeCopies).finally(() => setBusy(false))
  }
  const { projects, architectures, versions, simulationRuns } = backup.workspace
  const nothing = plan.missing.length + plan.different.length === 0

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 50, display: 'grid', placeItems: 'center', background: 'rgba(0,0,0,.55)' }}>
      <div role="dialog" aria-modal="true" aria-label="Restore a backup" style={{ width: 500, maxWidth: 'calc(100vw - 40px)', maxHeight: 'calc(100vh - 64px)', overflowY: 'auto', boxSizing: 'border-box', padding: 20, borderRadius: 12, border: '1px solid var(--color-line-strong)', background: 'var(--color-elevated)' }}>
        <h2 style={{ margin: 0, fontSize: 15 }}>Restore the backup from {new Date(backup.createdAt).toLocaleString()}</h2>
        <p style={text}>
          It holds {count(projects.length, 'project')}, {count(architectures.length, 'design')}, {count(versions.length, 'snapshot')}, and {count(simulationRuns.length, 'saved run')}. Nothing you have now is changed or deleted.
        </p>
        <ProjectNames title="Not here: come back as they were" names={plan.missing.map((p) => p.name)} />
        <ProjectNames title="Here, but different: can be added as copies" names={plan.different.map((p) => p.name)} />
        <ProjectNames title="Here already, the same: skipped" names={plan.same.map((p) => p.name)} />
        {nothing && <p style={text}>There is nothing to restore.</p>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 18 }}>
          <button type="button" autoFocus={nothing} disabled={busy} onClick={onCancel} style={button}>{nothing ? 'Close' : 'Cancel'}</button>
          {plan.different.length > 0 && (
            <button type="button" disabled={busy} onClick={restore(true)} style={plan.missing.length > 0 ? button : primary}>{plan.missing.length > 0 ? 'Add all, with copies' : 'Add as copies'}</button>
          )}
          {plan.missing.length > 0 && (
            <button type="button" autoFocus disabled={busy} onClick={restore(false)} style={primary}>{busy ? 'Restoring…' : `Restore ${count(plan.missing.length, 'project')}`}</button>
          )}
        </div>
      </div>
    </div>
  )
}

export function count(n: number, noun: string): string {
  return `${n} ${noun}${n === 1 ? '' : 's'}`
}

function ProjectNames({ title, names }: { title: string; names: string[] }) {
  if (names.length === 0) return null
  return (
    <div style={{ marginTop: 12 }}>
      <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--color-subtle)' }}>{title}</div>
      <ul style={{ margin: '4px 0 0', paddingLeft: 18, fontSize: 13, lineHeight: 1.6, overflowWrap: 'anywhere' }}>
        {names.map((name, i) => <li key={i}>{name}</li>)}
      </ul>
    </div>
  )
}

const text: React.CSSProperties = { margin: '10px 0 0', fontSize: 13, lineHeight: 1.5, color: 'var(--color-muted)' }
const button: React.CSSProperties = { padding: '8px 14px', borderRadius: 8, border: '1px solid var(--color-line)', background: 'var(--color-surface)', color: 'var(--color-foreground)', fontFamily: 'var(--font-sans)', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }
const primary: React.CSSProperties = { ...button, background: 'var(--color-accent)', color: 'var(--color-accent-foreground)' }
