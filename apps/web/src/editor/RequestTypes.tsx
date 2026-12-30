/** Kinds of requests (Simulate mode): each has a share of the traffic and its own path. */
import { useId, useState } from 'react'
import { ChevronDown, ChevronRight, Split, X } from 'lucide-react'
import type { AalFlow, AalRequestType } from '@artimus/aal-spec'
import { newId } from '../persistence/ids'
import { headingStyle, iconBtn, inputStyle } from './panel-styles'
import { nextShare, shareOf, type ReachableConnection } from './request-types'

const WHOLE_DESIGN = 'whole-design'

export function RequestTypes({
  types,
  apis,
  reachable,
  labelFor,
  selectedId,
  onSelect,
  connectionsOfApi,
  onChange,
  readOnly,
}: {
  types: AalRequestType[]
  /** APIs read from the code, offered as ready-made types. */
  apis: AalFlow[]
  reachable: ReachableConnection[]
  labelFor: (id: string) => string
  /** Its path is shown on the diagram. */
  selectedId: string | null
  onSelect: (id: string | null) => void
  connectionsOfApi: (api: AalFlow) => string[]
  onChange: (types: AalRequestType[]) => void
  readOnly: boolean
}) {
  const patch = (id: string, change: Partial<AalRequestType>) => onChange(types.map((t) => (t.id === id ? { ...t, ...change } : t)))
  const unused = apis.filter((a) => !types.some((t) => t.name === a.name))

  const add = (choice: string) => {
    const api = apis.find((a) => a.id === choice)
    if (!api && choice !== WHOLE_DESIGN) return
    const type: AalRequestType = {
      id: newId('type'),
      name: api?.name ?? `Request type ${types.length + 1}`,
      share: nextShare(types),
      connectionIds: api ? connectionsOfApi(api) : reachable.map((c) => c.id),
    }
    onChange([...types, type])
    onSelect(type.id)
  }

  if (readOnly && types.length === 0) return null
  return (
    <section aria-label="Request types" style={{ padding: 14, borderBottom: '1px solid var(--color-line)' }}>
      <div style={headingStyle}>
        <Split size={13} color="var(--color-accent)" /> Request types
      </div>
      {types.length === 0 && (
        <p style={{ margin: '0 0 10px', fontSize: 12, lineHeight: 1.5, color: 'var(--color-muted)' }}>
          Every request uses the whole design. Add types when some requests take a different path, such as 90% viewing and 10% ordering.
        </p>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: types.length > 0 ? 10 : 0 }}>
        {types.map((type) => (
          <TypeRow
            key={type.id}
            type={type}
            percent={shareOf(type, types) * 100}
            open={type.id === selectedId}
            reachable={reachable}
            labelFor={labelFor}
            readOnly={readOnly}
            onToggle={() => onSelect(type.id === selectedId ? null : type.id)}
            onChange={(change) => patch(type.id, change)}
            onRemove={() => {
              if (type.id === selectedId) onSelect(null)
              onChange(types.filter((t) => t.id !== type.id))
            }}
          />
        ))}
      </div>
      {!readOnly && (
        <select aria-label="Add a request type" value="" onChange={(e) => add(e.target.value)} style={inputStyle}>
          <option value="">Add a request type…</option>
          <option value={WHOLE_DESIGN}>New, then choose its path</option>
          {unused.length > 0 && (
            <optgroup label="APIs in this design">
              {unused.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </optgroup>
          )}
        </select>
      )}
    </section>
  )
}

function TypeRow({
  type,
  percent,
  open,
  reachable,
  labelFor,
  readOnly,
  onToggle,
  onChange,
  onRemove,
}: {
  type: AalRequestType
  percent: number
  open: boolean
  reachable: ReachableConnection[]
  labelFor: (id: string) => string
  readOnly: boolean
  onToggle: () => void
  onChange: (change: Partial<AalRequestType>) => void
  onRemove: () => void
}) {
  const used = new Set(type.connectionIds)
  const pathId = useId()
  const toggle = (id: string) => onChange({ connectionIds: used.has(id) ? type.connectionIds.filter((c) => c !== id) : [...type.connectionIds, id] })
  return (
    <div data-testid="request-type" style={{ borderRadius: 8, border: `1px solid ${open ? 'var(--color-accent)' : 'var(--color-line)'}`, background: 'var(--color-surface)', padding: 6 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
        <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={pathId} title={open ? 'Hide its path' : 'Show its path on the diagram'} aria-label={`Path of ${type.name}`} style={iconBtn}>
          {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </button>
        <CommitField label="Name" value={type.name} disabled={readOnly} onCommit={(name) => name.trim() && onChange({ name: name.trim() })} style={{ flex: 1, minWidth: 0 }} />
        <CommitField
          label={`Share of ${type.name}`}
          type="number"
          value={String(type.share)}
          disabled={readOnly}
          onCommit={(text) => {
            const share = Number(text)
            if (text !== '' && Number.isFinite(share) && share >= 0) onChange({ share })
          }}
          style={{ width: 52, textAlign: 'right' }}
        />
        {!readOnly && (
          <button type="button" onClick={onRemove} aria-label={`Remove ${type.name}`} title="Remove" style={iconBtn}>
            <X size={13} />
          </button>
        )}
      </div>
      <div style={{ padding: '3px 4px 0 28px', fontSize: 11, color: 'var(--color-subtle)' }}>
        {Math.round(percent * 10) / 10}% of requests · {type.connectionIds.length} {type.connectionIds.length === 1 ? 'connection' : 'connections'}
      </div>
      {open && (
        <div id={pathId} style={{ maxHeight: 220, overflowY: 'auto', margin: '6px 0 2px', paddingTop: 4, borderTop: '1px solid var(--color-line)' }}>
          {reachable.length === 0 && <div style={{ fontSize: 11.5, color: 'var(--color-subtle)', padding: 4 }}>Nothing is connected to where traffic enters.</div>}
          {reachable.map((c) => (
            <label key={c.id} style={{ display: 'flex', alignItems: 'flex-start', gap: 7, padding: '3px 4px', paddingLeft: 4 + Math.min(c.depth, 5) * 10, fontSize: 11.5, lineHeight: 1.4, color: used.has(c.id) ? 'var(--color-foreground)' : 'var(--color-subtle)', cursor: readOnly ? 'default' : 'pointer' }}>
              <input type="checkbox" checked={used.has(c.id)} disabled={readOnly} onChange={() => toggle(c.id)} style={{ margin: '2px 0 0', accentColor: 'var(--color-accent)' }} />
              <span style={{ overflowWrap: 'anywhere' }}>{labelFor(c.id)}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  )
}

/** Writes on blur or Enter, so typing is one undo step. */
function CommitField({ label, value, type = 'text', disabled, onCommit, style }: { label: string; value: string; type?: 'text' | 'number'; disabled: boolean; onCommit: (value: string) => void; style: React.CSSProperties }) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <input
      type={type}
      min={type === 'number' ? 0 : undefined}
      aria-label={label}
      title={type === 'number' ? 'Share: 90 and 10 mean 90% and 10%' : value}
      disabled={disabled}
      value={draft ?? value}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (draft !== null && draft !== value) onCommit(draft)
        setDraft(null)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
      }}
      style={{ ...inputStyle, padding: '4px 6px', fontSize: 12, ...style }}
    />
  )
}
