/** Design checks below the properties: advice that can be dismissed with a reason. */
import { useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, Lightbulb } from 'lucide-react'
import { DESIGN_RULES, readDismissedChecks, runDesignChecks, type AalDocument, type DesignFinding, type DismissedCheck } from '@artimus/aal-spec'
import { panelNote, textButton } from '../project/panel-styles'

export function DesignChecks({ doc, onFocusEntity, onChange }: { doc: AalDocument; onFocusEntity: (id: string) => void; /** Absent when the design cannot be changed. */ onChange?: (dismissed: DismissedCheck[]) => void }) {
  const [open, setOpen] = useState(false)
  /** The findings a reason is being typed for. */
  const [asking, setAsking] = useState<string[] | null>(null)
  const [reason, setReason] = useState('')
  const findings = useMemo(() => runDesignChecks(doc), [doc])
  const dismissed = useMemo(() => readDismissedChecks(doc), [doc])
  const reasonOf = new Map(dismissed.map((d) => [d.id, d.reason]))
  const active = findings.filter((f) => !reasonOf.has(f.id))
  const put = findings.filter((f) => reasonOf.has(f.id))
  const Arrow = open ? ChevronDown : ChevronRight

  const ask = (ids: string[]) => {
    setAsking(ids)
    setReason('')
  }
  const dismiss = () => {
    const text = reason.trim()
    if (!asking || !text) return
    onChange?.([...dismissed.filter((d) => !asking.includes(d.id)), ...asking.map((id) => ({ id, reason: text }))])
    setAsking(null)
  }
  const form = (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        dismiss()
      }}
      style={{ display: 'flex', gap: 6, margin: '4px 0 8px' }}
    >
      <input autoFocus value={reason} onChange={(e) => setReason(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setAsking(null)} placeholder="Why is this fine here?" aria-label="Reason for dismissing" style={{ flex: 1, minWidth: 0, padding: '5px 8px', borderRadius: 7, border: '1px solid var(--color-line)', background: 'var(--color-surface)', color: 'var(--color-foreground)', fontFamily: 'var(--font-sans)', fontSize: 12 }} />
      <button type="submit" disabled={!reason.trim()} style={{ ...textButton, opacity: reason.trim() ? 1 : 0.5 }}>Dismiss</button>
    </form>
  )
  const same = (ids: string[]) => asking !== null && asking.join() === ids.join()
  const show = (f: DesignFinding) => (
    <button type="button" onClick={() => onFocusEntity(f.entityIds[0]!)} title="Show it on the diagram" style={{ flex: 1, minWidth: 0, padding: 0, border: 'none', background: 'transparent', color: 'var(--color-foreground)', fontFamily: 'var(--font-sans)', fontSize: 12, lineHeight: 1.45, textAlign: 'left', overflowWrap: 'anywhere', cursor: 'pointer' }}>{f.message}</button>
  )

  return (
    <section aria-label="Design checks" style={{ flexShrink: 0, maxHeight: '40%', overflowY: 'auto', borderTop: '1px solid var(--color-line)' }}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} style={{ position: 'sticky', top: 0, display: 'flex', alignItems: 'center', gap: 8, width: '100%', padding: '10px 14px', border: 'none', background: 'var(--color-background)', color: 'var(--color-subtle)', fontFamily: 'var(--font-sans)', fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.6, cursor: 'pointer' }}>
        <Arrow size={13} /> Design checks
        <span style={{ color: active.length > 0 ? '#fbbf24' : '#34d399' }}>{active.length === 0 ? 'none open' : `${active.length} open`}</span>
      </button>
      {open && (
        <div style={{ padding: '0 14px 12px' }}>
          {findings.length === 0 && <p style={panelNote}>Nothing to point out.</p>}
          {DESIGN_RULES.map((rule) => {
            const items = active.filter((f) => f.rule === rule.id)
            if (items.length === 0) return null
            const all = items.map((f) => f.id)
            return (
              <div key={rule.id} style={{ marginBottom: 14 }}>
                <div style={{ display: 'flex', gap: 7, fontSize: 12.5, fontWeight: 600 }}><Lightbulb size={14} color="#fbbf24" style={{ flexShrink: 0, marginTop: 1 }} />{rule.title}</div>
                <p style={{ ...panelNote, margin: '2px 0 6px' }}>{rule.why}</p>
                {items.map((f) => (
                  <div key={f.id}>
                    <div data-testid="design-check" style={{ display: 'flex', alignItems: 'baseline', gap: 6, padding: '3px 0' }}>
                      {show(f)}
                      {onChange && <button type="button" onClick={() => ask([f.id])} aria-label={`Dismiss: ${f.message}`} style={{ ...textButton, padding: 0, fontSize: 11.5 }}>Dismiss</button>}
                    </div>
                    {same([f.id]) && form}
                  </div>
                ))}
                {onChange && items.length > 1 && (same(all) ? form : <button type="button" onClick={() => ask(all)} style={{ ...textButton, padding: '3px 0', fontSize: 11.5 }}>Dismiss all {items.length}</button>)}
              </div>
            )
          })}
          {put.length > 0 && (
            <details>
              <summary style={{ fontSize: 12, color: 'var(--color-muted)', cursor: 'pointer' }}>{put.length} dismissed</summary>
              {put.map((f) => (
                <div key={f.id} style={{ display: 'flex', alignItems: 'baseline', gap: 6, padding: '5px 0' }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    {show(f)}
                    <p style={{ ...panelNote, overflowWrap: 'anywhere' }}>{DESIGN_RULES.find((r) => r.id === f.rule)!.title}. “{reasonOf.get(f.id)}”</p>
                  </div>
                  {onChange && <button type="button" onClick={() => onChange(dismissed.filter((d) => d.id !== f.id))} aria-label={`Bring back: ${f.message}`} style={{ ...textButton, padding: 0, fontSize: 11.5 }}>Bring back</button>}
                </div>
              ))}
            </details>
          )}
        </div>
      )}
    </section>
  )
}
