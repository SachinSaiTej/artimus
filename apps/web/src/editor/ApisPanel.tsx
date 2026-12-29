/**
 * APIs or scheduled jobs found in the source code, grouped by the component they start in.
 * Selecting one shows its path on the canvas and lists each step with the file
 * and line it was read from.
 */
import { useMemo, useState } from 'react'
import { Clock, ListOrdered, Route, Search, X } from 'lucide-react'
import type { AalFlow } from '@artimus/aal-spec'
import { SourceLine } from '../code/SourceLinks'
import { filterFlows } from './flow-path'
import { flowActions, isHandover, stepAction } from './flow-summary'

/** Which list the panel shows. */
export type FlowView = 'apis' | 'jobs'
export const inView = (view: FlowView) => (flow: AalFlow): boolean => (flow.kind === 'schedule') === (view === 'jobs')

const METHOD_COLOR: Record<string, string> = {
  GET: '#34d399',
  POST: '#60a5fa',
  PUT: '#fbbf24',
  PATCH: '#fbbf24',
  DELETE: '#f87171',
}
const KIND_LABEL: Record<AalFlow['kind'], string> = { http: 'ANY', grpc: 'gRPC', message: 'EVENT', schedule: 'JOB' }

export function badgeOf(flow: AalFlow): { badge: string; color: string } {
  const badge = flow.method && flow.method !== 'ANY' ? flow.method : KIND_LABEL[flow.kind]
  return { badge, color: METHOD_COLOR[badge] ?? '#a78bfa' }
}

export function ApisPanel({
  view,
  flows,
  selectedId,
  nameOf,
  onSelect,
  onSequence,
  onClose,
}: {
  view: FlowView
  /** Only the flows of this view. */
  flows: AalFlow[]
  selectedId: string | null
  nameOf: (id: string) => string
  /** Null clears the selection. */
  onSelect: (id: string | null) => void
  /** Shows its calls in order; absent when the code is not known. */
  onSequence?: (flow: AalFlow) => void
  onClose: () => void
}) {
  const [query, setQuery] = useState('')
  const title = view === 'jobs' ? 'Jobs' : 'APIs'
  const Icon = view === 'jobs' ? Clock : Route
  const groups = useMemo(() => {
    const byEntry = new Map<string, AalFlow[]>()
    for (const f of filterFlows(flows, query, nameOf)) byEntry.set(f.entry, [...(byEntry.get(f.entry) ?? []), f])
    return [...byEntry]
  }, [flows, query, nameOf])

  return (
    <aside
      aria-label={title}
      style={{
        width: view === 'jobs' ? 340 : 300,
        flexShrink: 0,
        display: 'flex',
        flexDirection: 'column',
        borderRight: '1px solid var(--color-line)',
        background: 'var(--color-background)',
        fontFamily: 'var(--font-sans)',
      }}
    >
      <header style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '12px 14px 8px' }}>
        <Icon size={16} color="var(--color-accent)" />
        <span style={{ fontSize: 13.5, fontWeight: 700 }}>{title}</span>
        <span style={{ fontSize: 12, color: 'var(--color-subtle)' }}>{flows.length}</span>
        <div style={{ flex: 1 }} />
        <button type="button" onClick={onClose} title={`Close ${title}`} style={iconButton}>
          <X size={15} />
        </button>
      </header>

      {flows.length === 0 ? (
        <p style={{ ...note, padding: '4px 14px' }}>
          No {view === 'jobs' ? 'scheduled jobs' : 'APIs'} in this architecture. They appear when it is created from Python or Java code with{' '}
          <code style={{ fontFamily: 'var(--font-mono)' }}>npm run ingest</code>.
        </p>
      ) : (
        <>
          <div style={{ position: 'relative', padding: '0 14px 10px' }}>
            <Search size={14} style={{ position: 'absolute', left: 23, top: 9, color: 'var(--color-subtle)', pointerEvents: 'none' }} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search ${title}…`}
              aria-label={`Search ${title}`}
              style={searchInput}
            />
          </div>
          <div style={{ flex: 1, overflowY: 'auto', padding: '0 10px 14px' }}>
            {groups.length === 0 && <p style={note}>No {title} match “{query.trim()}”.</p>}
            {groups.map(([entry, items]) => (
              <section key={entry} style={{ marginBottom: 14 }}>
                <h3 style={{ margin: 0, padding: '4px 6px', fontSize: 11, fontWeight: 600, color: 'var(--color-muted)' }}>{nameOf(entry)}</h3>
                {items.map((flow) => (
                  <FlowRow key={flow.id} flow={flow} open={flow.id === selectedId} nameOf={nameOf} onToggle={() => onSelect(flow.id === selectedId ? null : flow.id)} onSequence={flow.handler && onSequence ? () => onSequence(flow) : undefined} />
                ))}
              </section>
            ))}
          </div>
        </>
      )}
    </aside>
  )
}

function FlowRow({ flow, open, nameOf, onToggle, onSequence }: { flow: AalFlow; open: boolean; nameOf: (id: string) => string; onToggle: () => void; onSequence?: () => void }) {
  const actions = flow.kind === 'schedule' ? flowActions(flow, nameOf) : []
  const { badge, color } = badgeOf(flow)
  return (
    <div style={{ borderRadius: 8, background: open ? 'var(--color-surface)' : 'transparent', border: `1px solid ${open ? 'var(--color-line)' : 'transparent'}` }}>
      <button type="button" onClick={onToggle} aria-expanded={open} title={flow.name} style={rowButton}>
        <span style={{ width: 46, flexShrink: 0, fontFamily: 'var(--font-mono)', fontSize: 10, fontWeight: 800, color }}>{badge}</span>
        <span style={{ overflowWrap: 'anywhere', fontFamily: 'var(--font-mono)', fontSize: 11.5, lineHeight: 1.4 }}>
          {flow.path ?? flow.name}
          {flow.timing && <span style={{ display: 'block', fontFamily: 'var(--font-sans)', fontSize: 11, color: 'var(--color-muted)' }}>{flow.timing}</span>}
          {flow.kind === 'schedule' && actions.length === 0 && !open && (
            <span data-testid="job-summary" style={{ display: 'block', marginTop: 2, fontFamily: 'var(--font-sans)', fontSize: 11.5, color: 'var(--color-subtle)' }}>
              No calls to other systems found
            </span>
          )}
          {actions.length > 0 && !open && (
            <span data-testid="job-summary" style={{ display: 'block', marginTop: 2, fontFamily: 'var(--font-sans)', fontSize: 11.5 }}>
              {actions.slice(0, 3).join(' · ')}
              {actions.length > 3 ? ` · ${actions.length - 3} more` : ''}
            </span>
          )}
        </span>
      </button>
      {open && (
        <div data-testid="api-steps" style={{ padding: '2px 10px 10px' }}>
          {flow.description && <p style={{ ...note, padding: '0 0 8px', color: 'var(--color-foreground)' }}>{flow.description}</p>}
          {onSequence && <CallsInOrder onClick={onSequence} />}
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
                    <span style={{ display: 'block', overflowWrap: 'anywhere', color: 'var(--color-muted)' }}>{s.query && !isHandover(flow, s) ? stepAction(s, nameOf) : s.label}</span>
                    {s.query && (
                      <code data-testid="step-query" style={queryBlock}>
                        {s.query.text}
                      </code>
                    )}
                    {s.file && <SourceLine file={s.file} line={s.line} within={s.in} />}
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

/** Opens the sequence diagram of an API or job. */
export function CallsInOrder({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} style={{ display: 'flex', alignItems: 'center', gap: 6, margin: '2px 0 10px', padding: '5px 10px', borderRadius: 7, border: '1px solid var(--color-line-strong)', background: 'transparent', color: 'var(--color-foreground)', fontFamily: 'var(--font-sans)', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
      <ListOrdered size={13} /> Show calls in order
    </button>
  )
}

const note: React.CSSProperties = { margin: 0, padding: '2px 6px', fontSize: 12, lineHeight: 1.5, color: 'var(--color-subtle)' }

const queryBlock: React.CSSProperties = {
  display: 'block',
  maxHeight: 180,
  overflowY: 'auto',
  margin: '4px 0',
  padding: '6px 8px',
  borderRadius: 6,
  border: '1px solid var(--color-line)',
  background: 'var(--color-background)',
  fontFamily: 'var(--font-mono)',
  fontSize: 11,
  lineHeight: 1.5,
  whiteSpace: 'pre-wrap',
  overflowWrap: 'anywhere',
}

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
