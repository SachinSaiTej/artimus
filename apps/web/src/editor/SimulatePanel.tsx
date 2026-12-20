/**
 * Right-rail simulation dashboard (shown in Simulate mode). Controls the workload
 * (entry + arrival rate), runs the analytical engine, and shows overall + per
 * component metrics. Units and the model's nature are labelled inline.
 */
import { Play, Zap, TriangleAlert } from 'lucide-react'
import type { SimulationResult } from '@artimus/simulation-engine'
import { STATUS_COLOR, formatUtilization } from './sim-view'

function fmt(n: number | null, unit = ''): string {
  if (n === null) return '∞'
  return `${Math.round(n * 100) / 100}${unit}`
}

export function SimulatePanel({
  entryId,
  rate,
  components,
  result,
  onEntryChange,
  onRateChange,
  onRun,
  onFocusEntity,
}: {
  entryId: string | null
  rate: number
  components: { id: string; name: string }[]
  result: SimulationResult | null
  onEntryChange: (id: string) => void
  onRateChange: (rate: number) => void
  onRun: () => void
  onFocusEntity: (id: string) => void
}) {
  return (
    <aside
      style={{
        width: 320,
        flexShrink: 0,
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        borderLeft: '1px solid var(--color-line)',
        background: 'var(--color-background)',
        fontFamily: 'var(--font-sans)',
      }}
    >
      {/* Controls */}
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
            marginBottom: 12,
          }}
        >
          <Zap size={13} color="var(--color-accent)" /> Simulation
        </div>

        <label style={{ display: 'block', marginBottom: 10 }}>
          <span style={labelStyle}>Traffic enters at</span>
          <select
            value={entryId ?? ''}
            onChange={(e) => onEntryChange(e.target.value)}
            style={inputStyle}
          >
            {components.length === 0 && <option value="">(no components)</option>}
            {components.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>

        <label style={{ display: 'block', marginBottom: 12 }}>
          <span style={labelStyle}>Arrival rate (requests / sec)</span>
          <input
            type="number"
            min={0}
            value={Number.isFinite(rate) ? rate : ''}
            onChange={(e) => onRateChange(Math.max(0, Number(e.target.value) || 0))}
            style={inputStyle}
          />
        </label>

        <button
          type="button"
          onClick={onRun}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 7,
            width: '100%',
            padding: '9px 14px',
            borderRadius: 8,
            border: '1px solid var(--color-line)',
            background: 'var(--color-accent)',
            color: 'var(--color-accent-foreground)',
            fontSize: 13,
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          <Play size={15} /> Run simulation
        </button>
      </div>

      {/* Results */}
      <div style={{ flex: 1, overflowY: 'auto', padding: 14 }}>
        {!result ? (
          <div style={{ fontSize: 12.5, color: 'var(--color-subtle)' }}>
            Set a workload and run to see utilization, latency, and bottlenecks.
          </div>
        ) : (
          <Results result={result} onFocusEntity={onFocusEntity} />
        )}
      </div>

      <div
        style={{
          padding: '9px 14px',
          borderTop: '1px solid var(--color-line)',
          fontSize: 10.5,
          color: 'var(--color-subtle)',
          lineHeight: 1.5,
        }}
      >
        λ=arrival, μ=capacity, ρ=utilization, Rc=response time. Steady-state M/M/1
        approximation — a design aid, not a production prediction.
      </div>
    </aside>
  )
}

function Results({
  result,
  onFocusEntity,
}: {
  result: SimulationResult
  onFocusEntity: (id: string) => void
}) {
  const { summary } = result
  return (
    <div>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 7,
          marginBottom: 10,
          fontSize: 12.5,
          fontWeight: 600,
          color: summary.saturated ? '#f87171' : '#34d399',
        }}
      >
        {summary.saturated ? <TriangleAlert size={14} /> : <Zap size={14} />}
        {summary.saturated ? 'Saturated' : 'Healthy'}
      </div>

      <Metric label="Throughput" value={fmt(summary.throughputRps, ' rps')} />
      <Metric label="End-to-end latency" value={fmt(summary.endToEndLatencyMs, ' ms')} />
      <Metric label="Entry rate" value={fmt(summary.entryRateRps, ' rps')} />

      {summary.bottleneckIds.length > 0 && (
        <div style={{ margin: '12px 0 4px', fontSize: 11.5, color: 'var(--color-muted)' }}>
          Bottlenecks (worst first)
        </div>
      )}

      <div style={{ marginTop: 12 }}>
        <div style={{ ...labelStyle, marginBottom: 6 }}>Components</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {result.components.map((c) => (
            <button
              key={c.componentId}
              type="button"
              onClick={() => onFocusEntity(c.componentId)}
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr auto auto',
                alignItems: 'center',
                gap: 8,
                width: '100%',
                textAlign: 'left',
                padding: '6px 8px',
                borderRadius: 7,
                border: '1px solid transparent',
                background: 'transparent',
                color: 'var(--color-foreground)',
                cursor: 'pointer',
                fontSize: 12,
              }}
            >
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {c.name}
              </span>
              <span
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: 11,
                  color:
                    c.status === 'overloaded'
                      ? '#f87171'
                      : c.status === 'warning'
                        ? '#fbbf24'
                        : 'var(--color-muted)',
                }}
              >
                ρ {formatUtilization(c.utilization)}
              </span>
              <span
                style={{
                  width: 9,
                  height: 9,
                  borderRadius: '50%',
                  background:
                    c.utilization === null ? '#64748b' : STATUS_COLOR[c.status],
                }}
              />
            </button>
          ))}
        </div>
      </div>

      {result.warnings.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <div style={{ ...labelStyle, marginBottom: 4 }}>Warnings</div>
          {result.warnings.map((w, i) => (
            <div key={i} style={{ fontSize: 11.5, color: '#fbbf24', marginBottom: 4 }}>
              {w.message}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        padding: '6px 0',
        fontSize: 13,
        borderBottom: '1px solid var(--color-line)',
      }}
    >
      <span style={{ color: 'var(--color-muted)' }}>{label}</span>
      <span style={{ fontWeight: 600 }}>{value}</span>
    </div>
  )
}

const labelStyle: React.CSSProperties = {
  display: 'block',
  fontSize: 11.5,
  color: 'var(--color-muted)',
  marginBottom: 4,
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '7px 9px',
  borderRadius: 7,
  border: '1px solid var(--color-line)',
  background: 'var(--color-surface)',
  color: 'var(--color-foreground)',
  fontSize: 12.5,
  fontFamily: 'var(--font-sans)',
  outline: 'none',
  boxSizing: 'border-box',
}
