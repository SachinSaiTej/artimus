/**
 * Right-rail simulation dashboard (Simulate mode). Controls the workload, runs the
 * analytical engine, and shows overall + per-component metrics, a load-sweep chart,
 * component drill-down, and A/B comparison against a captured baseline. The
 * stochastic engine (seeded discrete-event, run in a Web Worker) adds percentiles,
 * errors, drops, and time series.
 */
import { Calculator, Play, Zap, TriangleAlert, Flag, X } from 'lucide-react'
import {
  METRIC_DEFINITIONS,
  MODEL_ASSUMPTIONS,
  type AvailabilityReport,
  type ComponentEvidence,
  type ComponentMetrics,
  type ConnectionOutcome,
  type CostReport,
  type Fault,
  type MetricKey,
  type RequestTypeMetrics,
  type SimulationResult,
  type StochasticComponentMetrics,
  type StochasticResult,
  type Fix,
  DEFAULT_PEAK_MULTIPLIER,
  needsFix,
} from '@artimus/simulation-engine'
import { STATUS_COLOR, formatUtilization, judgedUtilization } from './sim-view'
import { CostCard } from './CostCard'
import { SweepChart } from './SweepChart'
import { TimeSeriesChart, type ShadedWindow } from './TimeSeriesChart'
import { describeFault } from './fault-view'
import { FaultsEditor } from './FaultsEditor'
import { ScenarioRunsPanel } from './ScenarioRunsPanel'
import type { LoadSweep } from './sweep'
import { FixCard } from './FixCard'
import type { FixSearchRun } from './try-fixes'
import type { PlaceKind, TrafficPattern, TrafficShape } from '@artimus/aal-spec'
import type { SimulationRun } from '../persistence/repository'

export type SimEngine = 'analytical' | 'stochastic'

/** Stochastic-mode state owned by the editor (runs are explicit: they take ~1 s). */
export interface StochasticPanelState {
  result: StochasticResult | null
  running: boolean
  /** Inputs changed since the shown run. */
  stale: boolean
  error: string | null
  seed: number
  durationSeconds: number
  onSeedChange: (seed: number) => void
  onDurationChange: (seconds: number) => void
  traffic: TrafficPattern
  onTrafficChange: (traffic: TrafficPattern) => void
}

const TRAFFIC_LABELS: Record<TrafficShape, string> = { steady: 'Steady', spike: 'Sudden spike', day: 'A day: quiet, busy, quiet' }

function fmt(n: number | null, unit = ''): string {
  if (n === null) return '∞'
  return `${Math.round(n * 100) / 100}${unit}`
}

function delta(curr: number | null, base: number | null, unit: string): string | null {
  if (curr === null || base === null) return null
  const d = curr - base
  if (Math.abs(d) < 1e-9) return null
  return `${d > 0 ? '+' : ''}${Math.round(d * 100) / 100}${unit}`
}

export function SimulatePanel({
  entryId,
  rate,
  components,
  connections,
  places,
  result,
  baseline,
  comparisonLabel,
  sweep,
  selectedComponentId,
  evidence,
  availability,
  cost,
  otherClouds,
  recovery,
  faults,
  labelFor,
  onEntryChange,
  onRateChange,
  onOpenCalculator,
  onRun,
  onFocusEntity,
  onSetBaseline,
  onClearBaseline,
  onAddFault,
  onRemoveFault,
  onClearFaults,
  scenarios,
  runs,
  onSaveScenario,
  onApplyScenario,
  onDeleteScenario,
  onSaveRun,
  onApplyRun,
  onDeleteRun,
  onClearRuns,
  engine,
  onEngineChange,
  stochastic,
  readOnly = false,
  requestTypes,
  fixes,
}: {
  /** The request type editor. */
  requestTypes: React.ReactNode
  /** Absent in a challenge: finding the fix is the exercise. */
  fixes?: { onFind: () => FixSearchRun | null; onApply?: (fix: Fix) => void }
  engine: SimEngine
  onEngineChange: (engine: SimEngine) => void
  /** A shared design: simulate freely, save nothing. */
  readOnly?: boolean
  stochastic: StochasticPanelState
  entryId: string | null
  rate: number
  components: { id: string; name: string }[]
  connections: { id: string; label: string }[]
  places: { id: string; name: string; kind: PlaceKind }[]
  result: SimulationResult | null
  baseline: SimulationResult | null
  comparisonLabel: string
  sweep: LoadSweep | null
  selectedComponentId: string | null
  /** Explanation for the selected component (same run, same faults). */
  evidence: ComponentEvidence | null
  /** Static availability / SPOF report for the current entry. */
  availability: AvailabilityReport | null
  /** Estimated monthly cost at the current rate. */
  cost: CostReport | null
  otherClouds: string[]
  /** What losing a zone or region means; empty without such a failure. */
  recovery: React.ReactNode
  faults: Fault[]
  labelFor: (id: string) => string
  onEntryChange: (id: string) => void
  onRateChange: (rate: number) => void
  onOpenCalculator: () => void
  onRun: () => void
  onFocusEntity: (id: string) => void
  onSetBaseline: () => void
  onClearBaseline: () => void
  onAddFault: (fault: Fault) => void
  onRemoveFault: (index: number) => void
  onClearFaults: () => void
  scenarios: { id: string; name: string }[]
  runs: SimulationRun[]
  onSaveScenario: (name: string) => void
  onApplyScenario: (id: string) => void
  onDeleteScenario: (id: string) => void
  onSaveRun: () => void
  onApplyRun: (run: SimulationRun) => void
  onDeleteRun: (id: string) => void
  onClearRuns: () => void
}) {
  const isStochastic = engine === 'stochastic'
  const shown: SimulationResult | null = isStochastic ? stochastic.result : result
  const selected = selectedComponentId
    ? shown?.components.find((c) => c.componentId === selectedComponentId) ?? null
    : null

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
      {/* One scroll area: with failures and scenarios listed, a results pane of its own would get no height. */}
      <div data-testid="simulate-scroll" style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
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

        <div role="radiogroup" aria-label="Simulation engine" style={segmentWrap}>
          {(['analytical', 'stochastic'] as const).map((e) => (
            <button
              key={e}
              type="button"
              role="radio"
              aria-checked={engine === e}
              onClick={() => onEngineChange(e)}
              title={
                e === 'analytical'
                  ? 'Instant steady-state queueing math (M/M/1)'
                  : 'Seeded request-level simulation: percentiles, errors, drops, recovery over time'
              }
              style={{
                ...segmentBtn,
                background: engine === e ? 'var(--color-accent-muted)' : 'transparent',
                color: engine === e ? 'var(--color-accent)' : 'var(--color-muted)',
              }}
            >
              {e === 'analytical' ? 'Analytical' : 'Stochastic'}
            </button>
          ))}
        </div>

        <label style={{ display: 'block', marginBottom: 10 }}>
          <span style={labelStyle}>Traffic enters at</span>
          <select value={entryId ?? ''} onChange={(e) => onEntryChange(e.target.value)} style={inputStyle}>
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
        <button type="button" onClick={onOpenCalculator} style={{ display: 'flex', alignItems: 'center', gap: 6, margin: '-6px 0 12px', padding: 0, border: 0, background: 'transparent', color: 'var(--color-accent)', fontFamily: 'var(--font-sans)', fontSize: 12, cursor: 'pointer' }}>
          <Calculator size={13} /> Work it out from your users
        </button>

        {isStochastic && (
          <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
            <label style={{ flex: 1, minWidth: 0 }}>
              <span style={labelStyle}>Traffic</span>
              <select aria-label="Traffic shape" value={stochastic.traffic.shape} onChange={(e) => stochastic.onTrafficChange({ ...stochastic.traffic, shape: e.target.value as TrafficShape })} style={inputStyle}>
                {(Object.keys(TRAFFIC_LABELS) as TrafficShape[]).map((shape) => (
                  <option key={shape} value={shape}>
                    {TRAFFIC_LABELS[shape]}
                  </option>
                ))}
              </select>
            </label>
            {stochastic.traffic.shape !== 'steady' && (
              <label style={{ width: 96 }} title="The arrival rate above is the quiet one">
                <span style={labelStyle}>Peak (times)</span>
                <input
                  type="number"
                  min={1}
                  max={100}
                  step={0.5}
                  value={stochastic.traffic.peakMultiplier ?? DEFAULT_PEAK_MULTIPLIER}
                  onChange={(e) => stochastic.onTrafficChange({ ...stochastic.traffic, peakMultiplier: Math.min(100, Math.max(1, Number(e.target.value) || 1)) })}
                  style={inputStyle}
                />
              </label>
            )}
          </div>
        )}
        {isStochastic && (
          <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
            <label style={{ flex: 1 }}>
              <span style={labelStyle}>Duration (s)</span>
              <input
                type="number"
                min={5}
                max={600}
                value={stochastic.durationSeconds}
                onChange={(e) => stochastic.onDurationChange(Math.min(600, Math.max(5, Number(e.target.value) || 60)))}
                style={inputStyle}
              />
            </label>
            <label style={{ flex: 1 }}>
              <span style={labelStyle}>Seed</span>
              <input
                type="number"
                value={stochastic.seed}
                onChange={(e) => stochastic.onSeedChange(Math.trunc(Number(e.target.value) || 0))}
                style={inputStyle}
              />
            </label>
          </div>
        )}

        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            onClick={onRun}
            style={{ ...primaryBtn, opacity: isStochastic && stochastic.running ? 0.7 : 1 }}
            disabled={isStochastic && stochastic.running}
          >
            <Play size={15} /> {isStochastic && stochastic.running ? 'Running…' : 'Run'}
          </button>
          {isStochastic ? null : baseline ? (
            <button type="button" onClick={onClearBaseline} style={secondaryBtn} title="Clear baseline">
              <X size={14} /> Baseline
            </button>
          ) : (
            <button
              type="button"
              onClick={onSetBaseline}
              style={secondaryBtn}
              title="Capture current run as baseline to compare against"
              disabled={!result}
            >
              <Flag size={14} /> Set baseline
            </button>
          )}
        </div>
      </div>

      {requestTypes}

      <FaultsEditor
        faults={faults}
        components={components}
        connections={connections}
        places={places}
        labelFor={labelFor}
        timed={isStochastic}
        onAdd={onAddFault}
        onRemove={onRemoveFault}
        onClear={onClearFaults}
      />

      {recovery}

      {/* Results */}
      <div style={{ padding: 14, borderBottom: '1px solid var(--color-line)' }}>
        {isStochastic ? (
          <>
            <StochasticResults
              state={stochastic}
              faults={faults}
              labelFor={labelFor}
              selected={selected as StochasticComponentMetrics | null}
              selectedComponentId={selectedComponentId}
              onFocusEntity={onFocusEntity}
              fixes={fixes}
            />
            {stochastic.result && cost && <CostCard report={cost} otherClouds={otherClouds} onFocusEntity={onFocusEntity} />}
          </>
        ) : !result ? (
          <div style={{ fontSize: 12.5, color: 'var(--color-subtle)' }}>
            Set a workload and run to see utilization, latency, and bottlenecks.
          </div>
        ) : (
          <>
            {selected && <DrillDown metrics={selected} evidence={evidence} />}
            <Summary result={result} baseline={baseline} comparisonLabel={comparisonLabel} labelFor={labelFor} />
            {fixes && needsFix(result) && <FixCard key={resultKey(result)} {...fixes} latencyLabel="Slowest path" />}
            {result.requestTypes && <TypeResults types={result.requestTypes} />}
            {availability && <AvailabilityCard report={availability} onFocusEntity={onFocusEntity} />}
            {cost && <CostCard report={cost} otherClouds={otherClouds} onFocusEntity={onFocusEntity} />}
            {sweep && sweep.points.length > 1 && (
              <div style={{ margin: '14px 0' }}>
                <SweepChart sweep={sweep} currentRate={rate} />
              </div>
            )}
            <ComponentList result={result} onFocusEntity={onFocusEntity} selectedId={selectedComponentId} />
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
            <details style={{ marginTop: 14, fontSize: 11.5, color: 'var(--color-muted)' }}>
              <summary style={{ cursor: 'pointer', ...labelStyle }}>Model assumptions</summary>
              <ul style={{ margin: '6px 0 0', paddingLeft: 16, lineHeight: 1.5 }}>
                {MODEL_ASSUMPTIONS.map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
            </details>
          </>
        )}
      </div>

      <ScenarioRunsPanel
        scenarios={scenarios}
        runs={runs}
        canSave={shown !== null}
        readOnly={readOnly}
        onSaveScenario={onSaveScenario}
        onApplyScenario={onApplyScenario}
        onDeleteScenario={onDeleteScenario}
        onSaveRun={onSaveRun}
        onApplyRun={onApplyRun}
        onDeleteRun={onDeleteRun}
        onClearRuns={onClearRuns}
      />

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
        {isStochastic
          ? 'Seeded discrete-event simulation: Poisson arrivals, M/M/c stations, exponential service. Same seed ⇒ same result. A design aid, not a production prediction.'
          : 'λ=arrival, μ=capacity, ρ=utilization, Rc=response time. Steady-state M/M/1 approximation — a design aid, not a production prediction.'}
      </div>
    </aside>
  )
}

const resultKeys = new WeakMap<SimulationResult, number>()
let nextResultKey = 0
/** A new result starts the search for fixes over. */
function resultKey(result: SimulationResult): number {
  if (!resultKeys.has(result)) resultKeys.set(result, nextResultKey++)
  return resultKeys.get(result)!
}

function TypeResults({ types }: { types: RequestTypeMetrics[] }) {
  const measured = types.some((t) => t.errorRate !== undefined)
  const cell: React.CSSProperties = { textAlign: 'right', padding: '4px 0 4px 8px', whiteSpace: 'nowrap', verticalAlign: 'top' }
  return (
    <table data-testid="type-results" style={{ width: '100%', borderCollapse: 'collapse', margin: '14px 0', fontSize: 11.5 }}>
      <thead>
        <tr style={{ color: 'var(--color-subtle)' }}>
          <th style={{ textAlign: 'left', fontWeight: 400 }}>Request type</th>
          <th style={{ ...cell, fontWeight: 400 }}>Answered</th>
          <th style={{ ...cell, fontWeight: 400 }}>{measured ? 'p95' : 'Latency'}</th>
          {measured && <th style={{ ...cell, fontWeight: 400 }}>Errors</th>}
        </tr>
      </thead>
      <tbody>
        {types.map((t) => {
          const latency = measured ? t.p95Ms ?? null : t.endToEndLatencyMs
          return (
            <tr key={t.typeId} style={{ borderTop: '1px solid var(--color-line)' }}>
              <th scope="row" style={{ textAlign: 'left', fontWeight: 600, padding: '4px 0', overflowWrap: 'anywhere' }}>{t.name}</th>
              <td style={cell}>{fmt(t.throughputRps, ' rps')}</td>
              <td style={{ ...cell, color: latency === null ? '#f87171' : undefined }}>{latency === null && (measured || t.throughputRps === 0) ? '—' : fmt(latency, ' ms')}</td>
              {measured && <td style={{ ...cell, color: t.errorRate ? '#f87171' : undefined }}>{pct(t.errorRate ?? 0)}</td>}
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

function Summary({
  result,
  baseline,
  comparisonLabel,
  labelFor,
}: {
  labelFor: (id: string) => string
  result: SimulationResult
  baseline: SimulationResult | null
  comparisonLabel: string
}) {
  const s = result.summary
  const b = baseline?.summary ?? null
  const { outage } = s
  const bad = s.saturated || outage !== undefined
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
          color: bad ? '#f87171' : '#34d399',
        }}
      >
        {bad ? <TriangleAlert size={14} /> : <Zap size={14} />}
        {outage ? 'Failing' : s.saturated ? 'Saturated' : 'Healthy'}
        {baseline && (
          <span style={{ color: 'var(--color-subtle)', fontWeight: 400 }}>· {comparisonLabel}</span>
        )}
      </div>

      {outage && (
        <p data-testid="outage" style={{ margin: '0 0 8px', fontSize: 12, lineHeight: 1.5, color: '#f87171' }}>
          {outage.failedShare > 0.9995 ? 'Every request fails' : `${pct(outage.failedShare)} of requests fail`}: {outage.causeIds.map(labelFor).join(' and ')} {outage.causeIds.length === 1 ? 'is' : 'are'} down.
        </p>
      )}
      <Metric metric="throughputRps" label="Throughput" value={fmt(s.throughputRps, ' rps')} delta={delta(s.throughputRps, b?.throughputRps ?? null, ' rps')} />
      <Metric metric="endToEndLatencyMs" label="End-to-end latency" value={outage && s.endToEndLatencyMs === null ? '—' : fmt(s.endToEndLatencyMs, ' ms')} delta={delta(s.endToEndLatencyMs, b?.endToEndLatencyMs ?? null, ' ms')} />
      <Metric metric="entryRateRps" label="Entry rate" value={fmt(s.entryRateRps, ' rps')} delta={null} />
    </div>
  )
}

function AvailabilityCard({
  report,
  onFocusEntity,
}: {
  report: AvailabilityReport
  onFocusEntity: (id: string) => void
}) {
  const nameOf = new Map(report.components.map((c) => [c.componentId, c.name]))
  const pct = (report.systemAvailability * 100).toFixed(report.systemAvailability > 0.999 ? 3 : 2)
  const anyAssumed = report.components.some((c) => c.critical && c.assumed)
  return (
    <div data-testid="availability" style={{ marginTop: 14 }}>
      <div style={{ ...labelStyle, marginBottom: 4 }}>Availability</div>
      <Metric label="System availability" value={`${pct}%`} delta={null} />
      <Metric
        label="Nines · downtime / year"
        value={`${Number.isFinite(report.nines) ? report.nines.toFixed(1) : '∞'} · ${formatDowntime(report.downtimeMinutesPerYear)}`}
        delta={null}
      />
      {report.spofIds.length > 0 ? (
        <div style={{ marginTop: 8, fontSize: 11.5 }}>
          <div style={{ color: '#fb923c', fontWeight: 700, marginBottom: 4 }}>
            Single points of failure ({report.spofIds.length})
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            {report.spofIds.map((id) => (
              <button key={id} type="button" onClick={() => onFocusEntity(id)} style={chipStyle} title="Add replicas to remove this SPOF">
                {nameOf.get(id) ?? id}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div style={{ marginTop: 8, fontSize: 11.5, color: '#34d399' }}>No single points of failure on the serving path.</div>
      )}
      <div style={{ marginTop: 6, fontSize: 10.5, color: 'var(--color-subtle)' }}>
        Product of 1 − (1 − A)^replicas over components reached synchronously from the entry.
        {anyAssumed && ' Some A values are catalogue defaults (assumed).'}
      </div>
    </div>
  )
}

function formatDowntime(minutes: number): string {
  if (minutes < 1) return `${Math.round(minutes * 60)} s`
  if (minutes < 120) return `${minutes.toFixed(minutes < 10 ? 1 : 0)} min`
  if (minutes < 48 * 60) return `${(minutes / 60).toFixed(1)} h`
  return `${(minutes / 1440).toFixed(1)} d`
}

const chipStyle: React.CSSProperties = {
  padding: '3px 8px',
  borderRadius: 999,
  border: '1px solid color-mix(in srgb, #fb923c 45%, transparent)',
  background: 'color-mix(in srgb, #fb923c 12%, transparent)',
  color: 'var(--color-foreground)',
  fontSize: 11,
  cursor: 'pointer',
}

function DrillDown({ metrics, evidence }: { metrics: ComponentMetrics; evidence: ComponentEvidence | null }) {
  const color =
    metrics.utilization === null ? 'var(--color-muted)' : STATUS_COLOR[metrics.status]
  return (
    <div
      style={{
        marginBottom: 14,
        padding: 12,
        borderRadius: 9,
        border: '1px solid var(--color-line)',
        background: 'var(--color-surface)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
        <span style={{ width: 9, height: 9, borderRadius: '50%', background: color }} />
        <span style={{ fontSize: 13, fontWeight: 600 }}>{metrics.name}</span>
      </div>
      <Metric metric="arrivalRateRps" label="Arrival (λ)" value={fmt(metrics.arrivalRateRps, ' rps')} delta={null} />
      <Metric metric="serviceRateRps" label="Capacity (μ)" value={metrics.serviceRateRps === null ? '— (uncapped)' : fmt(metrics.serviceRateRps, ' rps')} delta={null} />
      <Metric metric="utilization" label="Utilization (ρ)" value={formatUtilization(metrics.utilization)} delta={null} />
      {metrics.copies && <Metric label="Copies (autoscaling)" value={String(metrics.copies.max)} delta={null} />}
      <Metric metric="waitTimeMs" label="Wait (Wq)" value={fmt(metrics.waitTimeMs, ' ms')} delta={null} />
      <Metric metric="responseTimeMs" label="Response (Rc)" value={fmt(metrics.responseTimeMs, ' ms')} delta={null} />
      {evidence && <Evidence evidence={evidence} />}
    </div>
  )
}

function Evidence({ evidence }: { evidence: ComponentEvidence }) {
  return (
    <div data-testid="evidence" style={{ marginTop: 10, fontSize: 11.5, lineHeight: 1.5 }}>
      <div style={{ ...labelStyle, marginBottom: 4 }}>Why</div>
      <ul style={{ margin: 0, paddingLeft: 16, color: 'var(--color-foreground)' }}>
        {evidence.reasons.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
      {evidence.inflows.length > 0 && (
        <>
          <div style={{ ...labelStyle, margin: '8px 0 4px' }}>Load comes from</div>
          {evidence.inflows.map((i) => (
            <div key={i.connectionId} style={{ display: 'flex', gap: 8, justifyContent: 'space-between', color: 'var(--color-muted)', paddingRight: 2 }}>
              <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{i.fromName}</span>
              <span style={{ fontFamily: 'var(--font-mono)', whiteSpace: 'nowrap', flexShrink: 0 }}>
                {fmt(i.rateRps, ' rps')} · {Math.round(i.share * 100)}%
              </span>
            </div>
          ))}
        </>
      )}
      <div style={{ ...labelStyle, margin: '8px 0 4px' }}>Calculation</div>
      {evidence.calculations.map((c) => (
        <div key={c.metric} style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--color-muted)' }}>
          {c.expression}
        </div>
      ))}
    </div>
  )
}

function ComponentList({
  result,
  onFocusEntity,
  selectedId,
}: {
  result: SimulationResult
  onFocusEntity: (id: string) => void
  selectedId: string | null
}) {
  const bottlenecks = new Set(result.summary.bottleneckIds)
  return (
    <div style={{ marginTop: 12 }}>
      <div style={{ ...labelStyle, marginBottom: 6 }}>{result.components.some((c) => 'peakUtilization' in c) ? 'Components, load in their busiest 5 seconds' : 'Components'}</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        {result.components.map((c) => (
          <button
            key={c.componentId}
            type="button"
            onClick={() => onFocusEntity(c.componentId)}
            style={{
              display: 'grid',
              gridTemplateColumns: 'auto 1fr auto auto',
              alignItems: 'center',
              gap: 8,
              width: '100%',
              textAlign: 'left',
              padding: '6px 8px',
              borderRadius: 7,
              border: `1px solid ${c.componentId === selectedId ? 'var(--color-line)' : 'transparent'}`,
              background: c.componentId === selectedId ? 'var(--color-surface-hover)' : 'transparent',
              color: 'var(--color-foreground)',
              cursor: 'pointer',
              fontSize: 12,
            }}
          >
            {bottlenecks.has(c.componentId) ? (
              <TriangleAlert size={12} color="#f87171" />
            ) : (
              <span style={{ width: 12 }} />
            )}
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
              ρ {formatUtilization(judgedUtilization(c))}
            </span>
            <span
              style={{
                width: 9,
                height: 9,
                borderRadius: '50%',
                background: c.utilization === null ? '#64748b' : STATUS_COLOR[c.status],
              }}
            />
          </button>
        ))}
      </div>
    </div>
  )
}

function Metric({
  metric,
  label,
  value,
  delta: deltaStr,
}: {
  /** When set, the label shows the metric's definition (unit + formula) on hover. */
  metric?: MetricKey
  label: string
  value: string
  delta: string | null
}) {
  const def = metric ? METRIC_DEFINITIONS[metric] : undefined
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'baseline',
        padding: '6px 0',
        fontSize: 13,
        borderBottom: '1px solid var(--color-line)',
      }}
    >
      <span
        title={def ? `${def.description}\nFormula: ${def.formula}\nUnit: ${def.unit}` : undefined}
        style={{
          color: 'var(--color-muted)',
          ...(def && { textDecoration: 'underline dotted', textUnderlineOffset: 3, cursor: 'help' }),
        }}
      >
        {label}
      </span>
      <span style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}>
        {deltaStr && <span style={{ fontSize: 11, color: 'var(--color-subtle)' }}>{deltaStr}</span>}
        <span style={{ fontWeight: 600 }}>{value}</span>
      </span>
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

const primaryBtn: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 7,
  flex: 1,
  padding: '9px 14px',
  borderRadius: 8,
  border: '1px solid var(--color-line)',
  background: 'var(--color-accent)',
  color: 'var(--color-accent-foreground)',
  fontSize: 13,
  fontWeight: 600,
  cursor: 'pointer',
}

const secondaryBtn: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 6,
  padding: '9px 12px',
  borderRadius: 8,
  border: '1px solid var(--color-line)',
  background: 'var(--color-surface)',
  color: 'var(--color-foreground)',
  fontSize: 12.5,
  fontWeight: 600,
  cursor: 'pointer',
}

/* ------------------------------------------------------------- stochastic UI */

const COPY_COLORS = ['#a78bfa', '#34d399', '#fbbf24', '#60a5fa', '#f472b6']
const pct = (v: number) => `${Math.round(v * 1000) / 10}%`
const WARMUP_SHADE = 'color-mix(in srgb, var(--color-subtle) 14%, transparent)'
const FAULT_SHADE = 'color-mix(in srgb, #f87171 16%, transparent)'
const BREAKER_SHADE = 'color-mix(in srgb, #a78bfa 22%, transparent)'

function StochasticResults({
  state,
  faults,
  labelFor,
  selected,
  selectedComponentId,
  onFocusEntity,
  fixes,
}: {
  fixes?: { onFind: () => FixSearchRun | null; onApply?: (fix: Fix) => void }
  state: StochasticPanelState
  faults: Fault[]
  labelFor: (id: string) => string
  selected: StochasticComponentMetrics | null
  selectedComponentId: string | null
  onFocusEntity: (id: string) => void
}) {
  const r = state.result
  if (state.error) {
    return <div role="alert" style={{ fontSize: 12.5, color: '#f87171' }}>Simulation failed: {state.error}</div>
  }
  if (!r) {
    return (
      <div style={{ fontSize: 12.5, color: 'var(--color-subtle)' }}>
        {state.running
          ? 'Simulating…'
          : 'Press Run to simulate individual requests: tail latency, errors, dropped requests, and how the system recovers from timed failures.'}
      </div>
    )
  }
  const s = r.summary
  const total = r.simulatedSeconds
  const windows: ShadedWindow[] = [
    { fromSeconds: 0, toSeconds: r.warmupSeconds, color: WARMUP_SHADE, label: 'warm-up (excluded)' },
    ...faults.map((f) => {
      const from = f.startSeconds ?? 0
      return {
        fromSeconds: from,
        toSeconds: f.durationSeconds === undefined ? total : from + f.durationSeconds,
        color: FAULT_SHADE,
        label: describeFault(f, labelFor),
      }
    }),
    ...r.outcomes.flatMap((o) => (o.breakerOpen ?? []).map((w) => ({ ...w, color: BREAKER_SHADE, label: `breaker open: ${labelFor(o.connectionId)}` }))),
  ]
  const b = r.timeSeries.buckets
  const queued = r.components
    .filter((c) => c.maxQueueDepth > 0)
    .sort((x, y) => y.maxQueueDepth - x.maxQueueDepth)
    .slice(0, 3)
  const copies = Object.entries(r.timeSeries.copies ?? {})
  const changing = r.traffic !== undefined
  const QUEUE_COLORS = ['#f87171', '#fbbf24', '#60a5fa']
  const anyErrors = b.some((x) => x.errorRate > 0)

  return (
    <div data-testid="stochastic-results" style={{ opacity: state.stale || state.running ? 0.6 : 1 }}>
      {selected && <StochasticDrillDown metrics={selected} />}
      {state.stale && !state.running && (
        <div style={{ fontSize: 11.5, color: '#fbbf24', marginBottom: 8 }}>Inputs changed — run again to update.</div>
      )}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 7,
          marginBottom: 4,
          fontSize: 12.5,
          fontWeight: 600,
          color: s.saturated || s.errorRate > 0 ? '#f87171' : '#34d399',
        }}
      >
        {s.saturated || s.errorRate > 0 ? <TriangleAlert size={14} /> : <Zap size={14} />}
        {s.saturated ? 'Saturated' : s.errorRate > 0 ? 'Errors' : 'Healthy'}
      </div>
      <div style={{ fontSize: 10.5, color: 'var(--color-subtle)', marginBottom: 8 }}>
        {total}s simulated · first {r.warmupSeconds}s excluded · seed {r.seed} · {r.eventsProcessed.toLocaleString('en-US')} events
      </div>
      <Metric label="Throughput" value={fmt(s.throughputRps, ' rps')} delta={null} />
      <Metric label="Error rate" value={pct(s.errorRate)} delta={null} />
      <Metric label="Latency p50 / p95 / p99" value={s.latency ? `${fmt(s.latency.p50Ms)} / ${fmt(s.latency.p95Ms)} / ${fmt(s.latency.p99Ms)} ms` : '—'} delta={null} />
      <Metric label="Dropped (queue full)" value={s.droppedRequests.toLocaleString('en-US')} delta={null} />
      <Metric label="Timed-out calls" value={s.timedOutCalls.toLocaleString('en-US')} delta={null} />
      {s.retriedCalls > 0 && <Metric label="Retries" value={s.retriedCalls.toLocaleString('en-US')} delta={null} />}
      {s.rejectedCalls > 0 && <Metric label="Rejected by circuit breakers" value={s.rejectedCalls.toLocaleString('en-US')} delta={null} />}
      {s.degradedRequests > 0 && <Metric label="Answered without an optional part" value={pct(s.degradedRequests / Math.max(1, s.offeredRequests))} delta={null} />}
      {fixes && !state.stale && !state.running && needsFix(r) && <FixCard key={resultKey(r)} {...fixes} latencyLabel="Latency p95" />}
      {r.requestTypes && <TypeResults types={r.requestTypes} />}

      <TimeSeriesChart
        testId="chart-latency"
        title="End-to-end latency over time"
        unit=" ms"
        bucketSeconds={r.timeSeries.bucketSeconds}
        totalSeconds={total}
        windows={windows}
        series={[
          { label: 'p50', color: '#34d399', values: b.map((x) => x.p50Ms) },
          { label: 'p95', color: '#fbbf24', values: b.map((x) => x.p95Ms) },
          { label: 'p99', color: '#f87171', values: b.map((x) => x.p99Ms), dashed: true },
        ]}
      />
      <TimeSeriesChart
        testId="chart-throughput"
        title={changing ? 'Requests / sec' : 'Successful requests / sec'}
        unit=" rps"
        bucketSeconds={r.timeSeries.bucketSeconds}
        totalSeconds={total}
        windows={windows}
        series={[
          ...(changing ? [{ label: 'arriving', color: '#60a5fa', values: b.map((x) => x.offeredRps), dashed: true }] : []),
          { label: changing ? 'answered' : 'throughput', color: '#34d399', values: b.map((x) => (changing ? x.answeredRps : x.throughputRps)) },
        ]}
      />
      {copies.length > 0 && (
        <TimeSeriesChart
          testId="chart-copies"
          title="Copies running"
          unit=""
          bucketSeconds={r.timeSeries.bucketSeconds}
          totalSeconds={total}
          windows={windows}
          series={copies.slice(0, COPY_COLORS.length).map(([id, values], i) => ({ label: labelFor(id), color: COPY_COLORS[i]!, values }))}
        />
      )}
      {anyErrors && (
        <TimeSeriesChart
          testId="chart-errors"
          title="Error rate"
          unit="%"
          bucketSeconds={r.timeSeries.bucketSeconds}
          totalSeconds={total}
          windows={windows}
          series={[{ label: 'errors', color: '#f87171', values: b.map((x) => x.errorRate * 100) }]}
        />
      )}
      {s.retriedCalls > 0 && (
        <TimeSeriesChart
          testId="chart-retries"
          title="Retries / sec"
          unit=" rps"
          bucketSeconds={r.timeSeries.bucketSeconds}
          totalSeconds={total}
          windows={windows}
          series={[{ label: 'retries', color: '#a78bfa', values: b.map((x) => x.retriesPerSecond) }]}
        />
      )}
      {queued.length > 0 && (
        <TimeSeriesChart
          testId="chart-queue"
          title="Queue depth (deepest components)"
          unit=""
          bucketSeconds={r.timeSeries.bucketSeconds}
          totalSeconds={total}
          windows={windows}
          series={queued.map((c, i) => ({
            label: c.name,
            color: QUEUE_COLORS[i]!,
            values: r.timeSeries.queueDepth[c.componentId] ?? [],
          }))}
        />
      )}

      <FailingConnections outcomes={r.outcomes} labelFor={labelFor} onFocusEntity={onFocusEntity} />
      <ComponentList result={r} onFocusEntity={onFocusEntity} selectedId={selectedComponentId} />
      {r.warnings.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <div style={{ ...labelStyle, marginBottom: 4 }}>Warnings</div>
          {r.warnings.map((w, i) => (
            <div key={i} style={{ fontSize: 11.5, color: '#fbbf24', marginBottom: 4 }}>
              {w.message}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/** Connections where calls failed, were retried, or were rejected by a breaker. */
function FailingConnections({ outcomes, labelFor, onFocusEntity }: { outcomes: ConnectionOutcome[]; labelFor: (id: string) => string; onFocusEntity: (id: string) => void }) {
  const shown = outcomes.filter((o) => o.failed + o.retries + o.rejected > 0).sort((a, b) => b.failed + b.rejected - a.failed - a.rejected).slice(0, 8)
  if (shown.length === 0) return null
  const n = (value: number) => value.toLocaleString('en-US')
  return (
    <div data-testid="failing-connections" style={{ marginTop: 14 }}>
      <div style={{ ...labelStyle, marginBottom: 4 }}>Failing connections</div>
      {shown.map((o) => {
        const open = (o.breakerOpen ?? []).reduce((sum, w) => sum + w.toSeconds - w.fromSeconds, 0)
        return (
          <button
            key={o.connectionId}
            type="button"
            onClick={() => onFocusEntity(o.connectionId)}
            style={{ display: 'block', width: '100%', padding: '6px 0', border: 'none', borderBottom: '1px solid var(--color-line)', background: 'transparent', color: 'var(--color-foreground)', textAlign: 'left', cursor: 'pointer', fontSize: 12, lineHeight: 1.5 }}
          >
            <span style={{ fontWeight: 600 }}>{labelFor(o.connectionId)}</span>
            <span style={{ display: 'block', fontSize: 11, color: 'var(--color-muted)' }}>
              {n(o.failed)} of {n(o.calls)} calls failed{o.timedOut > 0 && ` (${n(o.timedOut)} timed out)`}
              {o.retries > 0 && ` · ${n(o.retries)} were retries`}
              {o.rejected > 0 && ` · ${n(o.rejected)} rejected`}
            </span>
            {open > 0 && (
              <span style={{ display: 'block', fontSize: 11, color: '#a78bfa' }}>
                Breaker opened {o.breakerOpen!.length === 1 ? 'once' : `${o.breakerOpen!.length} times`}, open for {open.toFixed(1)} s
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}

function StochasticDrillDown({ metrics }: { metrics: StochasticComponentMetrics }) {
  const l = metrics.latency
  return (
    <div
      data-testid="stochastic-drilldown"
      style={{ marginBottom: 14, padding: 12, borderRadius: 9, border: '1px solid var(--color-line)', background: 'var(--color-surface)' }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
        <span style={{ width: 9, height: 9, borderRadius: '50%', background: metrics.utilization === null ? 'var(--color-muted)' : STATUS_COLOR[metrics.status] }} />
        <span style={{ fontSize: 13, fontWeight: 600 }}>{metrics.name}</span>
      </div>
      <Metric label="Workers (c)" value={metrics.workers === null ? '— (uncapped)' : String(metrics.workers)} delta={null} />
      <Metric label="Arrivals" value={fmt(metrics.arrivalRateRps, ' rps')} delta={null} />
      <Metric label="Utilization" value={formatUtilization(metrics.utilization)} delta={null} />
      {metrics.peakUtilization !== undefined && <Metric label="Busiest 5 seconds" value={formatUtilization(metrics.peakUtilization)} delta={null} />}
      {metrics.copies && <Metric label="Copies min / max / average" value={`${metrics.copies.min} / ${metrics.copies.max} / ${fmt(metrics.copies.average)}`} delta={null} />}
      <Metric label="Latency p50 / p95 / p99" value={l ? `${fmt(l.p50Ms)} / ${fmt(l.p95Ms)} / ${fmt(l.p99Ms)} ms` : '—'} delta={null} />
      <Metric label="Queue mean / max" value={`${fmt(metrics.meanQueueDepth)} / ${metrics.maxQueueDepth}`} delta={null} />
      <Metric label="Dropped · failed" value={`${metrics.dropped} · ${metrics.failed}`} delta={null} />
    </div>
  )
}

const segmentWrap: React.CSSProperties = {
  display: 'flex',
  gap: 2,
  padding: 2,
  marginBottom: 12,
  borderRadius: 8,
  border: '1px solid var(--color-line)',
  background: 'var(--color-surface)',
}

const segmentBtn: React.CSSProperties = {
  flex: 1,
  padding: '6px 8px',
  borderRadius: 6,
  border: 0,
  fontSize: 12,
  fontWeight: 600,
  cursor: 'pointer',
}
