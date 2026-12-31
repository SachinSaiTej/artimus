/** Shown once after the first sign-in: which projects of this browser should be in the account too? */
import { useEffect, useRef, useState } from 'react'
import type { Project } from '../persistence/repository'
import { count } from '../app/RestoreDialog'

export interface Copyable {
  project: Project
  designs: number
  /** Has a design made by reading code, which may not be allowed to leave this computer. */
  fromCode: boolean
}

export function CopyToAccountDialog({ choices, onCopy, onClose }: { choices: Copyable[]; onCopy: (ids: string[]) => Promise<void>; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [chosen, setChosen] = useState(() => new Set(choices.filter((c) => !c.fromCode).map((c) => c.project.id)))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])

  const toggle = (id: string) =>
    setChosen((before) => {
      const next = new Set(before)
      if (!next.delete(id)) next.add(id)
      return next
    })
  const copy = () => {
    setBusy(true)
    setError(null)
    onCopy([...chosen]).catch((e: unknown) => {
      setError(e instanceof Error ? e.message : String(e))
      setBusy(false)
    })
  }

  return (
    <dialog ref={ref} aria-label="Copy projects to your account" onCancel={(e) => { e.preventDefault(); if (!busy) onClose() }} style={{ width: 460, maxWidth: 'calc(100vw - 40px)', margin: 'auto', padding: 20, boxSizing: 'border-box', borderRadius: 12, border: '1px solid var(--color-line-strong)', background: 'var(--color-elevated)', color: 'var(--color-foreground)', fontFamily: 'var(--font-sans)' }}>
      <h2 style={{ margin: 0, fontSize: 15 }}>Copy projects to your account?</h2>
      <p style={text}>In the account, you have them on every computer. The ones in this browser stay as they are, until you delete them.</p>
      <div style={{ display: 'grid', gap: 2, maxHeight: '45vh', overflowY: 'auto', margin: '14px 0 0' }}>
        {choices.map(({ project, designs, fromCode }) => (
          <label key={project.id} style={{ display: 'flex', gap: 10, padding: '8px 6px', borderRadius: 8, cursor: 'pointer' }}>
            <input type="checkbox" disabled={busy} checked={chosen.has(project.id)} onChange={() => toggle(project.id)} />
            <span style={{ minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: 13, fontWeight: 600, overflowWrap: 'anywhere' }}>{project.name}{project.archived && ' (archived)'}</span>
              <span style={{ fontSize: 11.5, color: 'var(--color-muted)' }}>{count(designs, 'design')}{fromCode && ' · made from code, so check that it may leave this computer'}</span>
            </span>
          </label>
        ))}
      </div>
      {error && <p role="alert" style={{ ...text, color: '#f87171' }}>Nothing was copied. {error}</p>}
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 18 }}>
        <button type="button" disabled={busy} onClick={onClose} style={button}>Not now</button>
        <button type="button" autoFocus disabled={busy || chosen.size === 0} onClick={copy} style={{ ...button, background: 'var(--color-accent)', color: 'var(--color-accent-foreground)', opacity: chosen.size === 0 ? 0.5 : 1 }}>{busy ? 'Copying…' : `Copy ${count(chosen.size, 'project')}`}</button>
      </div>
      <p style={{ ...text, fontSize: 12 }}>You can do this later too, with <b>Copy to my account</b> on each project.</p>
    </dialog>
  )
}

const text: React.CSSProperties = { margin: '10px 0 0', fontSize: 13, lineHeight: 1.5, color: 'var(--color-muted)' }
const button: React.CSSProperties = { padding: '8px 14px', borderRadius: 8, border: '1px solid var(--color-line)', background: 'var(--color-surface)', color: 'var(--color-foreground)', fontFamily: 'var(--font-sans)', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }
