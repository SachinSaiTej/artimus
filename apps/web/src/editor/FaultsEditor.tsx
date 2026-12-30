/** Failure-injection editor (Simulate mode): add/remove faults applied before a run. */
import { useState } from 'react'
import { Plus, X, Bug } from 'lucide-react'
import { FAULT_KINDS, type Fault, type FaultKind } from '@artimus/simulation-engine'
import type { PlaceKind } from '@artimus/aal-spec'
import { FAULT_KIND_LABELS, defaultFault, describeFault } from './fault-view'

export function FaultsEditor({
  faults,
  components,
  connections,
  places,
  labelFor,
  onAdd,
  onRemove,
  onClear,
  timed = false,
}: {
  faults: Fault[]
  components: { id: string; name: string }[]
  connections: { id: string; label: string }[]
  places: { id: string; name: string; kind: PlaceKind }[]
  labelFor: (id: string) => string
  onAdd: (fault: Fault) => void
  onRemove: (index: number) => void
  onClear: () => void
  /** Stochastic mode: offer a start time and duration so recovery shows over time. */
  timed?: boolean
}) {
  const [kind, setKind] = useState<FaultKind>('component_outage')
  const [target, setTarget] = useState('')
  const [magnitude, setMagnitude] = useState('')
  const [startAt, setStartAt] = useState('')
  const [lasts, setLasts] = useState('')

  const placeKind = kind === 'zone_outage' ? 'zone' : kind === 'region_outage' ? 'region' : null
  const targetOptions = placeKind
    ? places.filter((p) => p.kind === placeKind)
    : kind === 'connection_outage'
      ? connections.map((c) => ({ id: c.id, name: c.label }))
      : components

  const add = () => {
    const t = target || targetOptions[0]?.id
    if (!t) return
    let fault = defaultFault(kind, t)
    const num = Number(magnitude)
    if (kind === 'capacity_degradation' && Number.isFinite(num)) {
      fault = { kind, targetId: t, remainingFraction: Math.min(1, Math.max(0, num)) }
    } else if (kind === 'latency_increase' && Number.isFinite(num) && magnitude !== '') {
      fault = { kind, targetId: t, factor: 1, addMs: Math.max(0, num) }
    }
    if (timed) {
      const start = Number(startAt)
      const duration = Number(lasts)
      if (startAt !== '' && Number.isFinite(start) && start >= 0) fault = { ...fault, startSeconds: start }
      if (lasts !== '' && Number.isFinite(duration) && duration > 0) fault = { ...fault, durationSeconds: duration }
    }
    onAdd(fault)
    setMagnitude('')
  }

  return (
    <div style={{ padding: 14, borderBottom: '1px solid var(--color-line)' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 7,
          fontSize: 11,
          textTransform: 'uppercase',
          letterSpacing: 0.6,
          color: 'var(--color-subtle)',
          marginBottom: 10,
        }}
      >
        <Bug size={13} color="#f87171" /> Failures
        {faults.length > 0 && (
          <button type="button" onClick={onClear} style={clearBtn}>
            clear
          </button>
        )}
      </div>

      {faults.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 10 }}>
          {faults.map((f, i) => (
            <div
              key={i}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '5px 8px',
                borderRadius: 7,
                background: 'color-mix(in srgb, #f87171 12%, transparent)',
                fontSize: 11.5,
                color: 'var(--color-foreground)',
              }}
            >
              <span style={{ flex: 1 }}>{describeFault(f, labelFor)}</span>
              <button type="button" onClick={() => onRemove(i)} style={iconBtn} title="Remove">
                <X size={12} />
              </button>
            </div>
          ))}
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <select
          aria-label="What fails"
          value={kind}
          onChange={(e) => {
            setKind(e.target.value as FaultKind)
            setTarget('')
          }}
          style={inputStyle}
        >
          {FAULT_KINDS.map((k) => (
            <option key={k} value={k}>
              {FAULT_KIND_LABELS[k]}
            </option>
          ))}
        </select>
        <select aria-label="Where" value={target} onChange={(e) => setTarget(e.target.value)} style={inputStyle}>
          {targetOptions.length === 0 && <option value="">{placeKind ? `(this design has no ${placeKind}s yet)` : '(none)'}</option>}
          {targetOptions.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
        {kind === 'capacity_degradation' && (
          <input
            type="number"
            step="0.1"
            min={0}
            max={1}
            placeholder="remaining fraction (0–1, e.g. 0.5)"
            value={magnitude}
            onChange={(e) => setMagnitude(e.target.value)}
            style={inputStyle}
          />
        )}
        {kind === 'latency_increase' && (
          <input
            type="number"
            min={0}
            placeholder="added latency (ms, e.g. 50)"
            value={magnitude}
            onChange={(e) => setMagnitude(e.target.value)}
            style={inputStyle}
          />
        )}
        {timed && (
          <div style={{ display: 'flex', gap: 6 }}>
            <input
              type="number"
              min={0}
              aria-label="Starts at (seconds)"
              placeholder="starts at (s, default 0)"
              value={startAt}
              onChange={(e) => setStartAt(e.target.value)}
              style={inputStyle}
            />
            <input
              type="number"
              min={0}
              aria-label="Lasts (seconds)"
              placeholder="lasts (s, default: all)"
              value={lasts}
              onChange={(e) => setLasts(e.target.value)}
              style={inputStyle}
            />
          </div>
        )}
        <button type="button" onClick={add} style={addBtn}>
          <Plus size={14} /> Add failure
        </button>
      </div>
    </div>
  )
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '6px 9px',
  borderRadius: 7,
  border: '1px solid var(--color-line)',
  background: 'var(--color-surface)',
  color: 'var(--color-foreground)',
  fontSize: 12,
  fontFamily: 'var(--font-sans)',
  outline: 'none',
  boxSizing: 'border-box',
}

const addBtn: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 6,
  padding: '7px 12px',
  borderRadius: 8,
  border: '1px solid var(--color-line)',
  background: 'var(--color-surface)',
  color: 'var(--color-foreground)',
  fontSize: 12,
  fontWeight: 600,
  cursor: 'pointer',
}

const iconBtn: React.CSSProperties = {
  display: 'grid',
  placeItems: 'center',
  width: 20,
  height: 20,
  borderRadius: 5,
  border: 'none',
  background: 'transparent',
  color: 'var(--color-muted)',
  cursor: 'pointer',
}

const clearBtn: React.CSSProperties = {
  marginLeft: 'auto',
  border: 'none',
  background: 'transparent',
  color: 'var(--color-subtle)',
  fontSize: 11,
  textTransform: 'none',
  letterSpacing: 0,
  cursor: 'pointer',
}
