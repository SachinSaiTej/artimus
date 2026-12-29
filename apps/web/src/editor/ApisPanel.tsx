/**
 * APIs found in the source code, grouped by the component that receives them.
 * Selecting one shows its path on the canvas and lists each step with the file
 * and line it was read from.
 */
import { useMemo, useState } from 'react'
import { Route, Search, X } from 'lucide-react'
import type { AalFlow } from '@artimus/aal-spec'
import { filterFlows } from './flow-path'

const METHOD_COLOR: Record<string, string> = {
  GET: '#34d399',
  POST: '#60a5fa',
  PUT: '#fbbf24',
  PATCH: '#fbbf24',
  DELETE: '#f87171',
}
const KIND_LABEL: Record<AalFlow['kind'], string> = { http: 'ANY', grpc: 'gRPC', message: 'EVENT', schedule: 'JOB' }

export function ApisPanel({
  flows,
  selectedId,
  nameOf,
  onSelect,
  onClose,
}: {
  flows: AalFlow[]
  selectedId: string | null
  nameOf: (id: string) => string
  /** Null clears the selection. */
  onSelect: (id: string | null) => void
  onClose: () => void
}) {
  const [query, setQuery] = useState('')
  const groups = useMemo(() => {
    const byEntry = new Map<string, AalFlow[]>()
    for (const f of filterFlows(flows, query, nameOf)) byEntry.set(f.entry, [...(byEntry.get(f.entry) ?? []), f])
    return [...byEntry]
  }, [flows, query, nameOf])

  return (
    <aside
      aria-label="APIs"
      style={{
        width: 300,
        flexShrink: 0,
        display: 'flex',
        flexDirection: 'column',
        borderRight: '1px solid var(--color-line)',
        background: 'var(--color-background)',
        fontFamily: 'var(--font-sans)',
      }}
    >
      <header style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '12px 14px 8px' }}>
        <Route size={16} color="var(--color-accent)" />
        <span style={{ fontSize: 13.5, fontWeight: 700 }}>APIs</span>
        <span style={{ fontSize: 12, color: 'var(--color-subtle)' }}>{flows.length}</span>
        <div style={{ flex: 1 }} />
        <button type="button" onClick={onClose} title="Close APIs" style={iconButton}>
          <X size={15} />
        </button>
      </header>

      {flows.length === 0 ? (
        <p style={{ ...note, padding: '4px 14px' }}>
          No APIs or scheduled jobs in this architecture. They appear when it is created from Python or Java code with{' '}
          <code style={{ fontFamily: 'var(--font-mono)' }}>npm run ingest</code>.
        </p>
      ) : (
        <>
          <div style={{ position: 'relative', padding: '0 14px 10px' }}>
            <Search size={14} style={{ position: 'absolute', left: 23, top: 9, color: 'var(--color-subtle)', pointerEvents: 'none' }} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search APIs and jobs…"
              aria-label="Search APIs"
              style={searchInput}
            />
          </div>
          <div style={{ flex: 1, overflowY: 'auto', padding: '0 10px 14px' }}>
            {groups.length === 0 && <p style={note}>No APIs match “{query.trim()}”.</p>}
            {groups.map(([entry, items]) => (
              <section key={entry} style={{ marginBottom: 14 }}>
                <h3 style={{ margin: 0, padding: '4px 6px', fontSize: 11, fontWeight: 600, color: 'var(--color-muted)' }}>{nameOf(entry)}</h3>
                {items.map((flow) => (
                  <FlowRow key={flow.id} flow={flow} open={flow.id === selectedId} nameOf={nameOf} onToggle={() => onSelect(flow.id === selectedId ? null : flow.id)} />
                ))}
              </section>
            ))}
          </div>
        </>
      )}
    </aside>
  )
}

function FlowRow({ flow, open, nameOf, onToggle }: { flow: AalFlow; open: boolean; nameOf: (id: string) => string; onToggle: () => void }) {
  const badge = flow.method && flow.method !== 'ANY' ? flow.method : KIND_LABEL[flow.kind]
  return (
    <div style={{ borderRadius: 8, background: open ? 'var(--color-surface)' : 'transparent', border: `1px solid ${open ? 'var(--color-line)' : 'transparent'}` }}>
      <button type="button" onClick={onToggle} aria-expanded={open} title={flow.name} style={rowButton}>
        <span style={{ width: 46, flexShrink: 0, fontFamily: 'var(--font-mono)', fontSize: 10, fontWeight: 800, color: METHOD_COLOR[badge] ?? '#a78bfa' }}>{badge}</span>
        <span style={{ overflowWrap: 'anywhere', fontFamily: 'var(--font-mono)', fontSize: 11.5, lineHeight: 1.4 }}>
          {flow.path ?? flow.name}
          {flow.timing && <span style={{ display: 'block', fontFamily: 'var(--font-sans)', fontSize: 11, color: 'var(--color-muted)' }}>{flow.timing}</span>}
        </span>
      </button>
      {open && (
        <div data-testid="api-steps" style={{ padding: '2px 10px 10px' }}>
          {flow.steps.length === 0 ? (
            <p style={note}>Handled inside {nameOf(flow.entry)}; it calls nothing else.</p>
          ) : (
            <ol style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 8 }}>
              {flow.steps.map((s, i) => (
                <li key={i} style={{ display: 'flex', gap: 8 }}>
                  <span style={{ width: 16, flexShrink: 0, textAlign: 'right', fontSize: 11, color: 'var(--color-subtle)' }}>{i + 1}</span>
                  <span style={{ minWidth: 0, fontSize: 12, lineHeight: 1.4 }}>
                    <span style={{ fontWeight: 600 }}>
                      {nameOf(s.from)} → {nameOf(s.to)}
                    </span>
                    {s.async && <span style={{ marginLeft: 6, fontSize: 10.5, color: '#60a5fa' }}>async</span>}
                    <span style={{ display: 'block', overflowWrap: 'anywhere', color: 'var(--color-muted)' }}>{s.label}</span>
                    {s.file && <SourceLine file={s.file} line={s.line} />}
                  </span>
                </li>
              ))}
            </ol>
          )}
          {flow.gaps.length > 0 && (
            <div style={{ marginTop: 10 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: '#fbbf24' }}>Could not follow</div>
              {flow.gaps.map((g) => (
                <p key={g} style={{ ...note, margin: '4px 0 0' }}>
                  {g}
                </p>
              ))}
            </div>
          )}
          {flow.file && (
            <div style={{ marginTop: 10, fontSize: 11, color: 'var(--color-subtle)' }}>
              Defined in <SourceLine file={flow.file} line={flow.line} />
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/** Java paths are long; the file name is what people look for, the full path is in the tooltip. */
function SourceLine({ file, line }: { file: string; line?: number }) {
  return (
    <span title={file} style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontFamily: 'var(--font-mono)', fontSize: 10.5, color: 'var(--color-subtle)' }}>
      {file.split('/').pop()}
      {line ? `:${line}` : ''}
    </span>
  )
}

const note: React.CSSProperties = { margin: 0, padding: '2px 6px', fontSize: 12, lineHeight: 1.5, color: 'var(--color-subtle)' }

const iconButton: React.CSSProperties = {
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

const rowButton: React.CSSProperties = {
  display: 'flex',
  alignItems: 'baseline',
  gap: 6,
  width: '100%',
  padding: '6px 8px',
  border: 'none',
  borderRadius: 8,
  background: 'transparent',
  color: 'var(--color-foreground)',
  textAlign: 'left',
  cursor: 'pointer',
}

const searchInput: React.CSSProperties = {
  width: '100%',
  padding: '7px 9px 7px 28px',
  borderRadius: 8,
  border: '1px solid var(--color-line)',
  background: 'var(--color-surface)',
  color: 'var(--color-foreground)',
  fontSize: 12.5,
  fontFamily: 'var(--font-sans)',
  outline: 'none',
  boxSizing: 'border-box',
}
