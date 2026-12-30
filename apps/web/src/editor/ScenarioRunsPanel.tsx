/**
 * Scenarios + run-history section of the Simulate panel.
 *
 * - Scenarios are named workload+fault configurations stored on the AAL document
 *   (so they export/import with the architecture). Apply one to load its config.
 * - Runs are a persisted history of executed simulations (config + summary),
 *   stored via the repository seam. Apply one to reload its config.
 */
import { useState } from 'react'
import { Bookmark, Clock, Play, Trash2, X } from 'lucide-react'
import type { SimulationRun } from '../persistence/repository'

export function ScenarioRunsPanel({
  scenarios,
  runs,
  canSave,
  onSaveScenario,
  onApplyScenario,
  onDeleteScenario,
  onSaveRun,
  onApplyRun,
  onDeleteRun,
  onClearRuns,
  readOnly = false,
}: {
  scenarios: { id: string; name: string }[]
  runs: SimulationRun[]
  canSave: boolean
  onSaveScenario: (name: string) => void
  onApplyScenario: (id: string) => void
  onDeleteScenario: (id: string) => void
  onSaveRun: () => void
  onApplyRun: (run: SimulationRun) => void
  onDeleteRun: (id: string) => void
  onClearRuns: () => void
  /** Scenarios can be applied, nothing can be saved or deleted. */
  readOnly?: boolean
}) {
  const [naming, setNaming] = useState(false)
  const [name, setName] = useState('')

  const commitScenario = () => {
    const trimmed = name.trim()
    if (trimmed) onSaveScenario(trimmed)
    setName('')
    setNaming(false)
  }

  return (
    <div style={{ borderBottom: '1px solid var(--color-line)' }}>
      {/* Scenarios */}
      <section style={{ padding: 14, borderBottom: '1px solid var(--color-line)' }}>
        <div style={headerRow}>
          <span style={headerLabel}>
            <Bookmark size={12} /> Scenarios
          </span>
          {!readOnly && (
            <button
              type="button"
              onClick={() => setNaming((v) => !v)}
              style={miniBtn}
              title="Save the current workload + faults as a scenario"
            >
              Save current
            </button>
          )}
        </div>

        {naming && (
          <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
            <input
              autoFocus
              value={name}
              placeholder="Scenario name"
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitScenario()
                if (e.key === 'Escape') {
                  setNaming(false)
                  setName('')
                }
              }}
              style={inputStyle}
            />
          </div>
        )}

        {scenarios.length === 0 && !naming ? (
          <div style={emptyNote}>{readOnly ? 'No saved scenarios.' : 'No saved scenarios. Save the current setup to reuse it.'}</div>
        ) : (
          scenarios.map((s) => (
            <div key={s.id} style={rowStyle}>
              <span style={rowName}>{s.name}</span>
              <button type="button" onClick={() => onApplyScenario(s.id)} style={rowBtn} title="Apply">
                <Play size={12} />
              </button>
              {!readOnly && (
                <button
                  type="button"
                  onClick={() => onDeleteScenario(s.id)}
                  style={{ ...rowBtn, color: '#f87171' }}
                  title="Delete scenario"
                >
                  <X size={13} />
                </button>
              )}
            </div>
          ))
        )}
      </section>

      {/* Run history */}
      {!readOnly && <section style={{ padding: 14 }}>
        <div style={headerRow}>
          <span style={headerLabel}>
            <Clock size={12} /> Run history
          </span>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              onClick={onSaveRun}
              disabled={!canSave}
              style={{ ...miniBtn, opacity: canSave ? 1 : 0.5, cursor: canSave ? 'pointer' : 'default' }}
              title="Save the current run to history"
            >
              Save run
            </button>
            {runs.length > 0 && (
              <button type="button" onClick={onClearRuns} style={miniBtn} title="Clear all runs">
                Clear
              </button>
            )}
          </div>
        </div>

        {runs.length === 0 ? (
          <div style={emptyNote}>No runs saved yet.</div>
        ) : (
          runs.map((r) => (
            <div key={r.id} style={{ ...rowStyle, alignItems: 'flex-start' }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={rowName}>{r.label}</div>
                <div style={{ fontSize: 10.5, color: 'var(--color-subtle)' }}>
                  {Math.round(r.summary.throughputRps)} rps ·{' '}
                  {r.summary.endToEndLatencyMs === null
                    ? r.summary.outage ? 'no answers' : '∞ latency'
                    : `${Math.round(r.summary.endToEndLatencyMs)} ms`}
                  {r.summary.outage ? ' · failing' : r.summary.saturated ? ' · saturated' : ''}
                  {r.config.faults.length > 0 ? ` · ${r.config.faults.length} fault(s)` : ''}
                </div>
              </div>
              <button type="button" onClick={() => onApplyRun(r)} style={rowBtn} title="Load this run's config">
                <Play size={12} />
              </button>
              <button
                type="button"
                onClick={() => onDeleteRun(r.id)}
                style={{ ...rowBtn, color: '#f87171' }}
                title="Delete run"
              >
                <Trash2 size={12} />
              </button>
            </div>
          ))
        )}
      </section>}
    </div>
  )
}

const headerRow: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  marginBottom: 10,
}

const headerLabel: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  fontSize: 11,
  textTransform: 'uppercase',
  letterSpacing: 0.6,
  color: 'var(--color-subtle)',
}

const miniBtn: React.CSSProperties = {
  padding: '4px 9px',
  borderRadius: 6,
  border: '1px solid var(--color-line)',
  background: 'var(--color-surface)',
  color: 'var(--color-muted)',
  fontSize: 11,
  fontWeight: 600,
  cursor: 'pointer',
}

const rowStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  padding: '7px 8px',
  borderRadius: 7,
  border: '1px solid var(--color-line)',
  background: 'var(--color-surface)',
  marginBottom: 5,
}

const rowName: React.CSSProperties = {
  flex: 1,
  minWidth: 0,
  fontSize: 12,
  fontWeight: 600,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
}

const rowBtn: React.CSSProperties = {
  display: 'grid',
  placeItems: 'center',
  width: 24,
  height: 24,
  borderRadius: 6,
  border: '1px solid transparent',
  background: 'transparent',
  color: 'var(--color-muted)',
  cursor: 'pointer',
  flexShrink: 0,
}

const emptyNote: React.CSSProperties = {
  fontSize: 11.5,
  color: 'var(--color-subtle)',
}

const inputStyle: React.CSSProperties = {
  flex: 1,
  minWidth: 0,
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
