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
  NETWORK_DEFAULTS,
  placements,
  placesOf,
  technologies,
  type AalComponent,
  type AalConnection,
  type AalDocument,
  type AalNetwork,
  type AalPlace,
  type AutoscalingConfig,
  type Cloud,
  CLOUD_NAMES,
  CLOUDS,
  type ConnectionType,
  type DismissedCheck,
  type ValidationIssue,
} from '@artimus/aal-spec'
import { AUTOSCALING_DEFAULTS, autoscalingOf, copiesOf, spreadCopies, CIRCUIT_BREAKER_DEFAULTS, DEFAULT_RETRY_BACKOFF_MS } from '@artimus/simulation-engine'
import { AlertTriangle, Calculator, CircleAlert, CheckCircle2, GitCompare } from 'lucide-react'
import { CATEGORY_PRESENTATION, getPresentation } from './presentation'
import { DECISION_FIELDS, readDecision, withDecisionField } from './decision'
import { readIngest, readSchedules } from './provenance'
import { CheckField, NumberField, Row, SectionLabel, SelectField, TextAreaField, TextField } from './fields'
import { togglePlace } from './places'
import { ProductField, StandbyFields } from './ProductFields'
import { logoOf, TypeIcon } from './technology'
import { DesignChecks } from './DesignChecks'
import { ImpactButton } from '../project/ImpactList'

export type ComponentPatch = { name?: string; product?: string | null; config?: Record<string, unknown>; metadata?: Record<string, unknown> }
export type ConnectionPatch = {
  type?: ConnectionType
  protocol?: string | undefined
  config?: Record<string, unknown>
}

export interface PlaceActions {
  onRename: (id: string, name: string) => void
  onMove: (id: string, regionId: string | null) => void
  onNetwork: (network: AalNetwork | null) => void
  onCloud: (cloud: Cloud | null, regionId?: string) => void
  onPlace: (componentId: string, placeIds: string[]) => void
}

export type InspectorSelection =
  | { kind: 'component'; component: AalComponent }
  | { kind: 'connection'; connection: AalConnection }
  | { kind: 'place'; place: AalPlace }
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
  doc,
  places,
  onImpact,
  onCompareWithCode,
  onDismissedChange,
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
  doc: AalDocument
  places: PlaceActions
  onImpact: (componentId: string) => void
  onCompareWithCode?: () => void
  onDismissedChange: (dismissed: DismissedCheck[]) => void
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
        {selection === null && <SummaryView summary={summary} readOnly={readOnly} cloud={doc.cloud} onCloud={places.onCloud} />}
        {selection?.kind === 'component' && (
          <ComponentForm component={selection.component} onChange={onComponentChange} challenge={challenge} logo={logoOf(technologies(doc).get(selection.component.id)?.services ?? [])} product={<ProductField key={selection.component.id} doc={doc} component={selection.component} readOnly={readOnly} onChange={(product) => onComponentChange(selection.component.id, { product })} />}>
            {!challenge && <RunsIn doc={doc} component={selection.component} onPlace={places.onPlace} />}
            {!challenge && selection.component.type !== 'client' && <StandbyFields doc={doc} component={selection.component} onChange={(standby) => onComponentChange(selection.component.id, { config: { standby } })} />}
          </ComponentForm>
        )}
        {selection?.kind === 'place' && <PlaceForm key={selection.place.id} doc={doc} place={selection.place} actions={places} />}
        {selection?.kind === 'connection' && (
          <ConnectionForm
            connection={selection.connection}
            componentName={componentName}
            onChange={onConnectionChange}
          />
        )}
      </fieldset>
      {selection?.kind === 'component' && selection.component.type !== 'client' && (
        <div style={{ padding: '10px 14px 0', borderTop: '1px solid var(--color-line)' }}><ImpactButton onClick={() => onImpact(selection.component.id)} /></div>
      )}
      {selection === null && (
        <div style={{ padding: '0 14px 14px', display: 'flex', flexDirection: 'column', gap: 8 }}>
          {onCompareWithCode && (
            <button type="button" onClick={onCompareWithCode} title="See where this design and the code no longer match" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7, width: '100%', padding: '8px 12px', borderRadius: 8, border: '1px solid var(--color-line)', background: 'var(--color-surface)', color: 'var(--color-muted)', fontFamily: 'var(--font-sans)', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}>
              <GitCompare size={14} /> Compare with the code
            </button>
          )}
          <button type="button" onClick={onOpenCalculator} title="From users per day to requests, storage, and servers" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7, width: '100%', padding: '8px 12px', borderRadius: 8, border: '1px solid var(--color-line)', background: 'var(--color-surface)', color: 'var(--color-muted)', fontFamily: 'var(--font-sans)', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}>
            <Calculator size={14} /> Calculator
          </button>
        </div>
      )}
      {!challenge && <DesignChecks doc={doc} onFocusEntity={onFocusEntity} onChange={readOnly ? undefined : onDismissedChange} />}
      <IssuesPanel issues={issues} onFocusEntity={onFocusEntity} />
    </aside>
  )
}

/* --------------------------------- Views ----------------------------------- */

function SummaryView({
  summary,
  readOnly,
  cloud,
  onCloud,
}: {
  summary: { systemName: string; componentCount: number; connectionCount: number }
  readOnly: boolean
  cloud: Cloud | undefined
  onCloud: PlaceActions['onCloud']
}) {
  return (
    <div>
      <SectionLabel>System</SectionLabel>
      <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 12 }}>{summary.systemName}</div>
      <Row label="Components" value={String(summary.componentCount)} />
      <Row label="Connections" value={String(summary.connectionCount)} />
      <div style={{ height: 12 }} />
      <SelectField label="Cloud" value={cloud ?? ''} options={['', ...CLOUDS]} labels={{ '': 'Not decided', ...CLOUD_NAMES }} onChange={(value) => onCloud((value || null) as Cloud | null)} />
      <p style={{ margin: 0, fontSize: 11.5, lineHeight: 1.5, color: 'var(--color-subtle)' }}>Shows what each component is called there, such as Amazon RDS. A region can use another cloud.</p>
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
  logo,
  product,
  children,
}: {
  component: AalComponent
  onChange: (id: string, patch: ComponentPatch) => void
  challenge: boolean
  logo?: string
  product: React.ReactNode
  children?: React.ReactNode
}) {
  const schedules = readSchedules(component.metadata)
  const def = getComponentTypeDef(component.type)
  const { icon: Icon, accent } = getPresentation(component.type, def?.category)
  const category = def?.category
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 14 }}>
        <TypeIcon logo={logo} icon={Icon} accent={accent} />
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
      {product}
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
      {children}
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

/** The regions and zones a component has copies in. Only shown when the design has some. */
function RunsIn({ doc, component, onPlace }: { doc: AalDocument; component: AalComponent; onPlace: PlaceActions['onPlace'] }) {
  const places = placesOf(doc)
  if (places.length === 0) return null
  const current = placements(doc).get(component.id) ?? []
  const ids = current.map((p) => p.id)
  const regions = places.filter((p) => p.kind === 'region')
  const inside = (id: string) => places.filter((p) => p.kind === 'zone' && p.parentId === id)
  const alone = places.filter((p) => p.kind === 'zone' && !regions.some((r) => r.id === p.parentId))
  const box = (place: AalPlace, label = place.name) => (
    <CheckField key={place.id} label={label} checked={ids.includes(place.id)} onChange={() => onPlace(component.id, togglePlace(places, ids, place.id))} />
  )
  const copies = copiesOf(component)
  const spread = spreadCopies(copies, current).filter((s) => s.copies > 0)
  return (
    <div data-testid="runs-in" style={{ margin: '4px 0 12px' }}>
      <SectionLabel>Runs in</SectionLabel>
      <div style={{ height: 8 }} />
      {regions.map((region) => (
        <div key={region.id}>
          {box(region, inside(region.id).length > 0 ? `${region.name}, no particular zone` : region.name)}
          <div style={{ paddingLeft: 16 }}>{inside(region.id).map((zone) => box(zone))}</div>
        </div>
      ))}
      {alone.map((zone) => box(zone))}
      <p style={{ margin: 0, fontSize: 11.5, lineHeight: 1.5, color: copies < current.length ? '#fbbf24' : 'var(--color-subtle)' }}>
        {current.length === 0
          ? 'In none of them: it never fails with a zone or region.'
          : copies < current.length
            ? `It has ${copies === 1 ? 'only 1 replica' : `only ${copies} replicas`}. Enter at least ${current.length} replicas to have a copy in each.`
            : `Copies: ${spread.map((s) => `${s.copies} in ${s.place.name}`).join(', ')}.`}
      </p>
    </div>
  )
}

function PlaceForm({ doc, place, actions }: { doc: AalDocument; place: AalPlace; actions: PlaceActions }) {
  const regions = placesOf(doc).filter((p) => p.kind === 'region')
  const zones = placesOf(doc).filter((p) => p.kind === 'zone' && p.parentId === place.id)
  const members = new Set([place, ...zones].flatMap((p) => p.componentIds))
  const names = doc.components.filter((c) => members.has(c.id)).map((c) => c.name)
  const setNetwork = (patch: AalNetwork) => {
    const next = Object.fromEntries(Object.entries({ ...doc.network, ...patch }).filter(([, v]) => v !== undefined))
    actions.onNetwork(Object.keys(next).length > 0 ? next : null)
  }
  return (
    <div data-testid="place-form">
      <SectionLabel>{place.kind === 'region' ? 'Region' : 'Zone'}</SectionLabel>
      <div style={{ height: 10 }} />
      <TextField label="Name" value={place.name} onCommit={(name) => actions.onRename(place.id, name || place.name)} />
      {place.kind === 'zone' && regions.length > 0 && (
        <SelectField
          label="Inside region"
          value={regions.some((r) => r.id === place.parentId) ? place.parentId! : ''}
          options={['', ...regions.map((r) => r.id)]}
          labels={{ '': 'None', ...Object.fromEntries(regions.map((r) => [r.id, r.name])) }}
          onChange={(id) => actions.onMove(place.id, id || null)}
        />
      )}
      {place.kind === 'region' && (
        <SelectField
          label="Cloud"
          value={place.cloud ?? ''}
          options={['', ...CLOUDS]}
          labels={{ '': `Same as the design (${doc.cloud ? CLOUD_NAMES[doc.cloud] : 'not decided'})`, ...CLOUD_NAMES }}
          onChange={(value) => actions.onCloud((value || null) as Cloud | null, place.id)}
        />
      )}
      <p style={{ margin: '0 0 16px', fontSize: 12, lineHeight: 1.5, color: 'var(--color-muted)' }}>
        {names.length > 0 ? `Runs here: ${names.join(', ')}.` : 'Nothing runs here yet. Drag components into the box, or tick it on a component.'}
      </p>
      <SectionLabel>Extra time per call, there and back</SectionLabel>
      <div style={{ height: 8 }} />
      <NumberField label="Between zones of a region (ms)" value={doc.network?.betweenZonesMs} placeholder={String(NETWORK_DEFAULTS.betweenZonesMs)} onCommit={(v) => setNetwork({ betweenZonesMs: v })} />
      <NumberField label="Between regions (ms)" value={doc.network?.betweenRegionsMs} placeholder={String(NETWORK_DEFAULTS.betweenRegionsMs)} onCommit={(v) => setNetwork({ betweenRegionsMs: v })} />
      <p style={{ margin: 0, fontSize: 11.5, lineHeight: 1.5, color: 'var(--color-subtle)' }}>
        For the whole design. Within a zone nothing is added. Regions far apart take longer: about 60 ms from one coast of the US to the other, 80 ms or more between continents.
      </p>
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
