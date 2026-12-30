/** Back-of-the-envelope calculator. The sums are shown, because in an interview they are the point. */
import { useEffect, useRef } from 'react'
import { Calculator, X } from 'lucide-react'
import { DEFAULT_ESTIMATE, estimate, type EstimateInput } from './estimate'

const FIELDS: { key: keyof EstimateInput; label: string; max?: number }[] = [
  { key: 'dailyUsers', label: 'Users per day' },
  { key: 'requestsPerUser', label: 'Requests per user per day' },
  { key: 'peakFactor', label: 'Peak ÷ average' },
  { key: 'readPercent', label: 'Reads (%)', max: 100 },
  { key: 'writeKb', label: 'Stored per write (KB)' },
  { key: 'responseKb', label: 'Size of an answer (KB)' },
  { key: 'keepYears', label: 'Keep data for (years)' },
  { key: 'copies', label: 'Copies of the data' },
  { key: 'serverRps', label: 'Requests/s one server handles' },
]

export function CalculatorDialog({ input, onChange, onSimulate, onClose }: { input: EstimateInput; onChange: (input: EstimateInput) => void; onSimulate: (peakRps: number) => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    dialog?.querySelector('input')?.focus()
    return () => dialog?.close()
  }, [])
  const { lines, peakRps } = estimate(input)
  // The simulator counts whole requests; anything above zero is worth at least one.
  const rate = Math.ceil(peakRps)

  return (
    <dialog
      ref={ref}
      aria-label="Calculator"
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onKeyDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      style={{ width: 'min(760px, calc(100vw - 40px))', maxHeight: 'calc(100vh - 48px)', margin: 'auto', padding: 0, borderRadius: 13, border: '1px solid var(--color-line-strong)', background: 'var(--color-elevated)', color: 'var(--color-foreground)', fontFamily: 'var(--font-sans)' }}
    >
      <div style={{ padding: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
          <Calculator size={17} color="var(--color-accent)" />
          <h2 style={{ margin: 0, fontSize: 15 }}>Back-of-the-envelope calculator</h2>
          <button type="button" aria-label="Close" onClick={onClose} style={{ marginLeft: 'auto', border: 0, background: 'transparent', color: 'var(--color-muted)', cursor: 'pointer' }}>
            <X size={16} />
          </button>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24, marginTop: 16 }}>
          <div style={{ flex: '1 1 240px' }}>
            {FIELDS.map(({ key, label, max }) => (
              <label key={key} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 8, fontSize: 12.5, color: 'var(--color-muted)' }}>
                {label}
                <input
                  type="number"
                  min={0}
                  max={max}
                  step="any"
                  value={input[key]}
                  onChange={(e) => {
                    const value = Number(e.target.value)
                    if (Number.isFinite(value)) onChange({ ...input, [key]: Math.min(max ?? 1e15, Math.max(0, value)) })
                  }}
                  style={{ width: 116, flexShrink: 0, boxSizing: 'border-box', padding: '6px 8px', borderRadius: 7, border: '1px solid var(--color-line)', background: 'var(--color-surface)', color: 'var(--color-foreground)', fontFamily: 'var(--font-mono)', fontSize: 12, textAlign: 'right' }}
                />
              </label>
            ))}
          </div>
          <dl style={{ flex: '1 1 320px', margin: 0 }}>
            {lines.map((line) => (
              <div key={line.key} data-testid={`estimate-${line.key}`} style={{ padding: '6px 0', borderBottom: '1px solid var(--color-line)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 13 }}>
                  <dt>{line.label}</dt>
                  <dd style={{ margin: 0, fontWeight: 700, whiteSpace: 'nowrap' }}>{line.value}</dd>
                </div>
                <div style={{ marginTop: 2, fontSize: 11, color: 'var(--color-subtle)' }}>{line.how}</div>
              </div>
            ))}
          </dl>
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 18 }}>
          <button type="button" onClick={() => onChange(DEFAULT_ESTIMATE)} style={button}>Start over</button>
          <button type="button" disabled={rate === 0} onClick={() => onSimulate(rate)} style={{ ...button, background: 'var(--color-accent)', color: 'var(--color-accent-foreground)', opacity: rate === 0 ? 0.5 : 1 }}>
            Simulate {rate.toLocaleString('en-US')} requests/s
          </button>
        </div>
      </div>
    </dialog>
  )
}

const button: React.CSSProperties = { padding: '8px 14px', borderRadius: 8, border: '1px solid var(--color-line)', background: 'var(--color-surface)', color: 'var(--color-foreground)', fontFamily: 'var(--font-sans)', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }
