/**
 * Right-rail properties inspector + live validation. Reads the selected AAL
 * entity and edits it through callbacks that mutate the canonical document in the
 * parent. Validation issues are computed by the parent (via @artimus/aal-spec)
 * and surfaced here; clicking an issue focuses the offending entity.
 */
import {
  baseAvailabilityOf,
  getComponentTypeDef,
  CONNECTION_TYPES,
  type AalComponent,
  type AalConnection,
  type AutoscalingConfig,
  type ConnectionType,
  type ValidationIssue,
} from '@artimus/aal-spec'
import { AUTOSCALING_DEFAULTS, autoscalingOf, CIRCUIT_BREAKER_DEFAULTS, DEFAULT_RETRY_BACKOFF_MS } from '@artimus/simulation-engine'
import { AlertTriangle, Calculator, CircleAlert, CheckCircle2 } from 'lucide-react'
import { CATEGORY_PRESENTATION, getPresentation } from './presentation'
import { DECISION_FIELDS, readDecision, withDecisionField } from './decision'
import { readIngest, readSchedules } from './provenance'

export type ComponentPatch = { name?: string; config?: Record<string, unknown>; metadata?: Record<string, unknown> }
export type ConnectionPatch = {
  type?: ConnectionType
  protocol?: string | undefined
  config?: Record<string, unknown>
}

export type InspectorSelection =
  | { kind: 'component'; component: AalComponent }
  | { kind: 'connection'; connection: AalConnection }
  | null

export function Inspector({
  selection,
  summary,
  issues,
  componentName,
  onComponentChange,
  onConnectionChange,
  onFocusEntity,
  onOpenCalculator,
  challenge = false,
  readOnly = false,
}: {
  selection: InspectorSelection
  summary: { systemName: string; componentCount: number; connectionCount: number }
  issues: ValidationIssue[]
  componentName: (id: string) => string
  onComponentChange: (id: string, patch: ComponentPatch) => void
  onConnectionChange: (id: string, patch: ConnectionPatch) => void
  onFocusEntity: (id: string) => void
  onOpenCalculator: () => void
  /** A challenge fixes latency, availability, and price. */
  challenge?: boolean
  readOnly?: boolean
}) {
  return (
    <aside
      style={{
        width: 288,
        flexShrink: 0,
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        borderLeft: '1px solid var(--color-line)',
        background: 'var(--color-background)',
        fontFamily: 'var(--font-sans)',
      }}
    >
      <fieldset disabled={readOnly} style={{ flex: 1, minWidth: 0, margin: 0, border: 0, overflowY: 'auto', padding: 14 }}>
        {selection === null && <SummaryView summary={summary} readOnly={readOnly} />}
        {selection?.kind === 'component' && (
          <ComponentForm component={selection.component} onChange={onComponentChange} challenge={challenge} />
        )}
        {selection?.kind === 'connection' && (
          <ConnectionForm
            connection={selection.connection}
            componentName={componentName}
            onChange={onConnectionChange}
          />
        )}
      </fieldset>
      {selection === null && (
        <div style={{ padding: '0 14px 14px' }}>
          <button type="button" onClick={onOpenCalculator} title="From users per day to requests, storage, and servers" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7, width: '100%', padding: '8px 12px', borderRadius: 8, border: '1px solid var(--color-line)', background: 'var(--color-surface)', color: 'var(--color-muted)', fontFamily: 'var(--font-sans)', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}>
            <Calculator size={14} /> Calculator
          </button>
        </div>
      )}
      <IssuesPanel issues={issues} onFocusEntity={onFocusEntity} />
    </aside>
  )
}

/* --------------------------------- Views ----------------------------------- */

function SummaryView({
  summary,
  readOnly,
}: {
  summary: { systemName: string; componentCount: number; connectionCount: number }
  readOnly: boolean
}) {
  return (
    <div>
      <SectionLabel>System</SectionLabel>
      <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 12 }}>{summary.systemName}</div>
      <Row label="Components" value={String(summary.componentCount)} />
      <Row label="Connections" value={String(summary.connectionCount)} />
      <p style={{ marginTop: 16, fontSize: 12, color: 'var(--color-subtle)', lineHeight: 1.5 }}>
        {readOnly
          ? 'This is a shared design. Look around and simulate it, or save a copy to change it.'
          : 'Select a component or connection to edit its properties. Drag between node handles to connect; press Delete to remove.'}
      </p>
    </div>
  )
}

function ComponentForm({
  component,
  onChange,
  challenge,
}: {
  component: AalComponent
  onChange: (id: string, patch: ComponentPatch) => void
  challenge: boolean
}) {
  const schedules = readSchedules(component.metadata)
  const def = getComponentTypeDef(component.type)
  const { icon: Icon, accent } = getPresentation(component.type, def?.category)
  const category = def?.category
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 14 }}>
        <span
          style={{
            display: 'grid',
            placeItems: 'center',
            width: 30,
            height: 30,
            borderRadius: 7,
            background: `color-mix(in srgb, ${accent} 16%, transparent)`,
            color: accent,
          }}
        >
          <Icon size={17} />
        </span>
        <div>
          <SectionLabel>Component</SectionLabel>
          <div style={{ fontSize: 12.5, color: 'var(--color-muted)' }}>
            {def?.label ?? component.type}
            {category && ` · ${CATEGORY_PRESENTATION[category].label}`}
          </div>
        </div>
      </div>

      {schedules.length > 0 && (
        <div data-testid="schedules" style={{ marginBottom: 14 }}>
          <SectionLabel>Runs on a schedule</SectionLabel>
          {schedules.map((s) => (
            <div key={s.name} style={{ padding: '6px 0', borderBottom: '1px solid var(--color-line)', fontSize: 12.5 }}>
              <div style={{ overflowWrap: 'anywhere', fontFamily: 'var(--font-mono)', fontSize: 11.5 }}>{s.name}</div>
              <div style={{ color: 'var(--color-muted)' }}>{s.timing}</div>
            </div>
          ))}
        </div>
      )}

      <TextField
        label="Name"
        value={component.name}
        onCommit={(v) => onChange(component.id, { name: v || component.name })}
      />
      <NumberField
        label="Capacity (req/s)"
        value={component.config.capacityRps}
        onCommit={(v) => onChange(component.id, { config: { capacityRps: v } })}
      />
      {!challenge && (
        <NumberField
          label="Processing latency (ms)"
          value={component.config.processingLatencyMs}
          onCommit={(v) => onChange(component.id, { config: { processingLatencyMs: v } })}
        />
      )}
      <NumberField
        label="Replicas"
        value={component.config.replicas}
        placeholder="1"
        onCommit={(v) => onChange(component.id, { config: { replicas: v } })}
      />
      {!challenge && def?.simulationBehavior !== 'source' && <AutoscalingFields component={component} onChange={(autoscaling) => onChange(component.id, { config: { autoscaling } })} />}
      {!challenge && (
        <NumberField
          label="Availability (0–1, per replica)"
          value={component.config.availability}
          placeholder={String(baseAvailabilityOf(component.type, undefined).value)}
          onCommit={(v) => onChange(component.id, { config: { availability: v } })}
        />
      )}
      <NumberField
        label="Queue capacity (stochastic)"
        value={component.config.queueCapacity}
        placeholder="unbounded"
        onCommit={(v) => onChange(component.id, { config: { queueCapacity: v } })}
      />
      {challenge ? (
        <div data-testid="fixed-values" style={{ marginBottom: 8 }}>
          <SectionLabel>Fixed in this challenge</SectionLabel>
          <Row label="Processing latency" value={`${def?.defaultConfig.processingLatencyMs ?? 0} ms`} />
          <Row label="Availability per replica" value={`${Number((baseAvailabilityOf(component.type, undefined).value * 100).toFixed(4))}%`} />
        </div>
      ) : (
        <NumberField
          label="Price ($ per month, whole component)"
          value={component.config.monthlyCostUsd}
          placeholder="estimated"
          onCommit={(v) => onChange(component.id, { config: { monthlyCostUsd: v } })}
        />
      )}
      <div data-testid="decision" style={{ margin: '16px 0' }}>
        <SectionLabel>Decision note</SectionLabel>
        <div style={{ height: 8 }} />
        {DECISION_FIELDS.map(({ key, label, placeholder }) => (
          <TextAreaField
            // One field per component: text typed here must never end up on the next one.
            key={`${component.id}:${key}`}
            label={label}
            value={readDecision(component.metadata)?.[key] ?? ''}
            placeholder={placeholder}
            onCommit={(text) => onChange(component.id, { metadata: { decision: withDecisionField(component.metadata, key, text) } })}
          />
        ))}
      </div>
      <Row label="Type id" value={component.type} mono />
      <Row label="ID" value={component.id} mono />
      <ProvenanceCard metadata={component.metadata} />
    </div>
  )
}

function AutoscalingFields({ component, onChange }: { component: AalComponent; onChange: (autoscaling: AutoscalingConfig | undefined) => void }) {
  const { autoscaling, capacityRps, replicas } = component.config
  const set = (patch: AutoscalingConfig) => onChange(Object.fromEntries(Object.entries({ ...autoscaling, ...patch }).filter(([, v]) => v !== undefined)))
  const copies = replicas ?? 1
  const wholeNumber = (v: number | undefined) => (v ? Math.max(1, Math.round(v)) : undefined)
  // The limits in use, with the gaps filled as the simulator fills them.
  const rule = autoscalingOf(component)
  return (
    <div data-testid="autoscaling">
      <CheckField label="Autoscaling: add copies when busy" checked={autoscaling !== undefined} onChange={(on) => onChange(on ? {} : undefined)} />
      {autoscaling && (
        <div style={{ paddingLeft: 12, marginBottom: 11, borderLeft: '2px solid var(--color-line)' }}>
          {!capacityRps && <p style={{ margin: '0 0 8px', fontSize: 11.5, lineHeight: 1.5, color: '#fbbf24' }}>Enter a capacity first: without one it never gets busy.</p>}
          <NumberField label="Minimum copies" value={autoscaling.minReplicas} placeholder={String(rule?.min ?? copies)} onCommit={(v) => set({ minReplicas: wholeNumber(v) })} />
          <NumberField label="Maximum copies" value={autoscaling.maxReplicas} placeholder={String(rule?.max ?? copies * AUTOSCALING_DEFAULTS.maxFactor)} onCommit={(v) => set({ maxReplicas: wholeNumber(v) })} />
          <NumberField
            label="Add a copy above (% load)"
            value={autoscaling.targetUtilization === undefined ? undefined : Math.round(autoscaling.targetUtilization * 100)}
            placeholder={String(AUTOSCALING_DEFAULTS.targetUtilization * 100)}
            onCommit={(v) => set({ targetUtilization: v ? Math.min(100, v) / 100 : undefined })}
          />
          <NumberField label="A new copy starts in (s)" value={autoscaling.startupSeconds} placeholder={String(AUTOSCALING_DEFAULTS.startupSeconds)} onCommit={(v) => set({ startupSeconds: v })} />
          {rule && (
            <p style={{ margin: 0, fontSize: 11.5, lineHeight: 1.5, color: 'var(--color-subtle)' }}>
              One copy handles {Math.round(rule.perCopyRps * 10) / 10} requests/s: the capacity above is for {copies === 1 ? '1 replica' : `${copies} replicas`}.
            </p>
          )}
        </div>
      )}
    </div>
  )
}

/** Where an ingested entity came from, and whether re-ingest still finds it. */
function ProvenanceCard({ metadata }: { metadata: Record<string, unknown> }) {
  const view = readIngest(metadata)
  if (!view) return null
  return (
    <div data-testid="provenance" style={{ marginTop: 14, fontSize: 11.5, lineHeight: 1.5 }}>
      <SectionLabel>Ingested from</SectionLabel>
      {view.stale && (
        <div style={{ margin: '6px 0', padding: '6px 8px', borderRadius: 7, background: 'color-mix(in srgb, #fbbf24 14%, transparent)', color: '#fbbf24' }}>
          Not found in the source on the last ingest. Delete it if it is gone.
        </div>
      )}
      {view.unreached && (
        <div style={{ color: '#fbbf24', marginTop: 4 }}>The call is in the code, but no API or job was found that uses it.</div>
      )}
      {view.synthetic && <div style={{ color: 'var(--color-muted)', marginTop: 4 }}>Added by ingest so the system can be simulated.</div>}
      {view.source && (
        <>
          <Row label="File" value={`${view.source.file}:${view.source.line}`} mono />
          <Row label="Detector · confidence" value={`${view.source.detector} · ${Math.round(view.source.confidence * 100)}%`} />
          {view.source.evidence && <div style={{ color: 'var(--color-muted)', marginTop: 6 }}>{view.source.evidence}</div>}
        </>
      )}
      {view.detectedType && (
        <div style={{ color: '#fbbf24', marginTop: 6 }}>The source now suggests type “{view.detectedType}”; your type was kept.</div>
      )}
      {view.assumedConfig.length > 0 && (
        <div style={{ color: 'var(--color-subtle)', marginTop: 6 }}>Assumed defaults: {view.assumedConfig.join(', ')}. Replace with real numbers.</div>
      )}
    </div>
  )
}

function ConnectionForm({
  connection,
  componentName,
  onChange,
}: {
  connection: AalConnection
  componentName: (id: string) => string
  onChange: (id: string, patch: ConnectionPatch) => void
}) {
  const { config } = connection
  const set = (patch: Record<string, unknown>) => onChange(connection.id, { config: patch })
  const waits = connection.type === 'synchronous'
  const breaker = config.circuitBreaker
  const setBreaker = (patch: Record<string, number | undefined>) => {
    const next = Object.fromEntries(Object.entries({ ...breaker, ...patch }).filter(([, v]) => v !== undefined))
    set({ circuitBreaker: next })
  }
  return (
    <div>
      <SectionLabel>Connection</SectionLabel>
      <div style={{ fontSize: 13, margin: '4px 0 14px', color: 'var(--color-muted)' }}>
        {componentName(connection.from)} → {componentName(connection.to)}
      </div>

      <SelectField
        label="Type"
        value={connection.type}
        options={CONNECTION_TYPES}
        onChange={(v) => onChange(connection.id, { type: v as ConnectionType })}
      />
      <TextField
        label="Protocol"
        value={connection.protocol ?? ''}
        placeholder="HTTP, gRPC, SQL, queue…"
        onCommit={(v) => onChange(connection.id, { protocol: v || undefined })}
      />
      <NumberField
        label="Latency (ms)"
        value={connection.config.latencyMs}
        onCommit={(v) => onChange(connection.id, { config: { latencyMs: v } })}
      />
      <NumberField
        label="Calls per request"
        value={typeof config.callsPerRequest === 'number' ? config.callsPerRequest : undefined}
        placeholder="1 (0.1 = one request in ten)"
        onCommit={(v) => set({ callsPerRequest: v || undefined })}
      />
      {waits ? (
        <div data-testid="resilience" style={{ marginTop: 16 }}>
          <SectionLabel>When a call fails</SectionLabel>
          <div style={{ height: 8 }} />
          <NumberField label="Timeout (ms), per try" value={config.timeoutMs} placeholder="waits forever" onCommit={(v) => set({ timeoutMs: v })} />
          <NumberField label="Retries (extra tries)" value={config.retries} placeholder="0" onCommit={(v) => set({ retries: v === undefined ? undefined : Math.floor(v) })} />
          {(config.retries ?? 0) > 0 && (
            <NumberField
              label="Wait before first retry (ms), doubles each time"
              value={config.retryBackoffMs}
              placeholder={String(DEFAULT_RETRY_BACKOFF_MS)}
              onCommit={(v) => set({ retryBackoffMs: v })}
            />
          )}
          <CheckField label="Optional: carry on without the answer" checked={config.optional === true} onChange={(on) => set({ optional: on ? true : undefined })} />
          <CheckField label="Circuit breaker: stop calling while it fails" checked={breaker !== undefined} onChange={(on) => set({ circuitBreaker: on ? {} : undefined })} />
          {breaker && (
            <div style={{ paddingLeft: 12, borderLeft: '2px solid var(--color-line)' }}>
              <NumberField
                label="Opens at failed calls (%)"
                value={breaker.failureThreshold === undefined ? undefined : Math.round(breaker.failureThreshold * 100)}
                placeholder={String(CIRCUIT_BREAKER_DEFAULTS.failureThreshold * 100)}
                onCommit={(v) => setBreaker({ failureThreshold: v ? Math.min(100, v) / 100 : undefined })}
              />
              <NumberField label="Measured over (s)" value={breaker.windowSeconds} placeholder={String(CIRCUIT_BREAKER_DEFAULTS.windowSeconds)} onCommit={(v) => setBreaker({ windowSeconds: v || undefined })} />
              <NumberField label="Needs at least (calls)" value={breaker.minimumCalls} placeholder={String(CIRCUIT_BREAKER_DEFAULTS.minimumCalls)} onCommit={(v) => setBreaker({ minimumCalls: v ? Math.max(1, Math.round(v)) : undefined })} />
              <NumberField label="Stays open (s)" value={breaker.openSeconds} placeholder={String(CIRCUIT_BREAKER_DEFAULTS.openSeconds)} onCommit={(v) => setBreaker({ openSeconds: v || undefined })} />
            </div>
          )}
        </div>
      ) : (
        <p style={{ fontSize: 11.5, color: 'var(--color-subtle)', lineHeight: 1.5 }}>Nobody waits for the answer here, so timeouts, retries, and circuit breakers do not apply.</p>
      )}
      <ProvenanceCard metadata={connection.metadata} />
    </div>
  )
}

/* ------------------------------- Validation -------------------------------- */

function IssuesPanel({
  issues,
  onFocusEntity,
}: {
  issues: ValidationIssue[]
  onFocusEntity: (id: string) => void
}) {
  const errors = issues.filter((i) => i.severity === 'error')
  const warnings = issues.filter((i) => i.severity === 'warning')
  return (
    <div style={{ borderTop: '1px solid var(--color-line)', maxHeight: '42%', overflowY: 'auto' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '10px 14px',
          fontSize: 11,
          textTransform: 'uppercase',
          letterSpacing: 0.6,
          color: 'var(--color-subtle)',
          position: 'sticky',
          top: 0,
          background: 'var(--color-background)',
        }}
      >
        Validation
        <span style={{ color: '#f87171' }}>{errors.length} err</span>
        <span style={{ color: '#fbbf24' }}>{warnings.length} warn</span>
      </div>

      {issues.length === 0 ? (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '4px 14px 14px',
            fontSize: 12.5,
            color: '#34d399',
          }}
        >
          <CheckCircle2 size={15} /> No issues — valid architecture.
        </div>
      ) : (
        <div style={{ padding: '0 8px 10px' }}>
          {issues.map((issue, idx) => {
            const isError = issue.severity === 'error'
            return (
              <button
                key={idx}
                type="button"
                onClick={() => issue.entityIds[0] && onFocusEntity(issue.entityIds[0])}
                title={issue.entityIds.length ? 'Focus affected entity' : undefined}
                style={{
                  display: 'flex',
                  gap: 8,
                  width: '100%',
                  textAlign: 'left',
                  padding: '7px 8px',
                  borderRadius: 7,
                  border: '1px solid transparent',
                  background: 'transparent',
                  color: 'var(--color-foreground)',
                  cursor: issue.entityIds.length ? 'pointer' : 'default',
                  fontSize: 12,
                }}
              >
                {isError ? (
                  <CircleAlert size={14} color="#f87171" style={{ flexShrink: 0, marginTop: 1 }} />
                ) : (
                  <AlertTriangle size={14} color="#fbbf24" style={{ flexShrink: 0, marginTop: 1 }} />
                )}
                <span style={{ lineHeight: 1.4 }}>
                  {issue.message}
                  <span
                    style={{
                      display: 'block',
                      fontSize: 10,
                      color: 'var(--color-subtle)',
                      fontFamily: 'var(--font-mono)',
                    }}
                  >
                    {issue.code}
                  </span>
                </span>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

/* --------------------------------- Fields ---------------------------------- */

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        fontSize: 11,
        textTransform: 'uppercase',
        letterSpacing: 0.6,
        color: 'var(--color-subtle)',
      }}
    >
      {children}
    </div>
  )
}

function Row({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        gap: 10,
        padding: '6px 0',
        fontSize: 12.5,
        borderBottom: '1px solid var(--color-line)',
      }}
    >
      <span style={{ color: 'var(--color-muted)' }}>{label}</span>
      <span
        style={{
          color: 'var(--color-foreground)',
          fontFamily: mono ? 'var(--font-mono)' : undefined,
          fontSize: mono ? 11 : 12.5,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          maxWidth: 160,
        }}
      >
        {value}
      </span>
    </div>
  )
}

function TextField({
  label,
  value,
  placeholder,
  onCommit,
}: {
  label: string
  value: string
  placeholder?: string
  onCommit: (value: string) => void
}) {
  return (
    <label style={fieldStyle}>
      <span style={fieldLabelStyle}>{label}</span>
      <input
        defaultValue={value}
        key={value}
        placeholder={placeholder}
        onBlur={(e) => onCommit(e.target.value.trim())}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
        }}
        style={inputStyle}
      />
    </label>
  )
}

function TextAreaField({ label, value, placeholder, onCommit }: { label: string; value: string; placeholder: string; onCommit: (value: string) => void }) {
  return (
    <label style={fieldStyle}>
      <span style={fieldLabelStyle}>{label}</span>
      <textarea
        defaultValue={value}
        key={value}
        rows={2}
        placeholder={placeholder}
        onBlur={(e) => {
          if (e.target.value.trim() !== value) onCommit(e.target.value)
        }}
        style={{ ...inputStyle, resize: 'vertical', lineHeight: 1.45, fieldSizing: 'content', minHeight: 50, maxHeight: 220 } as React.CSSProperties}
      />
    </label>
  )
}

function NumberField({
  label,
  value,
  placeholder = '—',
  onCommit,
}: {
  label: string
  value: number | undefined
  placeholder?: string
  onCommit: (value: number | undefined) => void
}) {
  return (
    <label style={fieldStyle}>
      <span style={fieldLabelStyle}>{label}</span>
      <input
        type="number"
        min={0}
        defaultValue={value ?? ''}
        key={value ?? ''}
        step="any"
        placeholder={placeholder}
        onBlur={(e) => {
          const raw = e.target.value.trim()
          if (raw === '') return onCommit(undefined)
          const n = Number(raw)
          onCommit(Number.isFinite(n) && n >= 0 ? n : undefined)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
        }}
        style={inputStyle}
      />
    </label>
  )
}

function CheckField({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, marginBottom: 11, fontSize: 12, lineHeight: 1.4, color: 'var(--color-foreground)', cursor: 'pointer' }}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} style={{ marginTop: 2, accentColor: 'var(--color-accent)' }} />
      {label}
    </label>
  )
}

function SelectField({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: string
  options: readonly string[]
  onChange: (value: string) => void
}) {
  return (
    <label style={fieldStyle}>
      <span style={fieldLabelStyle}>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} style={inputStyle}>
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    </label>
  )
}

const fieldStyle: React.CSSProperties = {
  display: 'block',
  marginBottom: 11,
}

const fieldLabelStyle: React.CSSProperties = {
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
