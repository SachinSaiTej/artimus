/** Traffic, failures, and results for all services of a project together. */
import { useState } from 'react'
import { ChevronDown, ChevronRight, Plus, X } from 'lucide-react'
import type { ProjectGraph, ServiceInput } from './project-graph'
import { entryPoints, type EntryResult, type PartResult, type ProjectSimulation, type ServiceStatus, type TrafficEntry } from './project-simulation'
import { panelHeading, panelNote, panelTitle, textButton } from './panel-styles'

/** What the user set; the designs themselves never change. */
export interface SimulationSetup {
  traffic: TrafficEntry[]
  down: string[]
  /** Share of the times a message is sent, 0–1, per topic. */
  shares: Record<string, number>
}

export const SERVICE_STATUS: Record<ServiceStatus, { color: string; label: string }> = {
  ok: { color: '#34d399', label: 'OK' },
  warning: { color: '#fbbf24', label: 'Busy' },
  overloaded: { color: '#f87171', label: 'Overloaded' },
  down: { color: '#f87171', label: 'Down' },
  idle: { color: '#64748b', label: 'No traffic' },
}

const percent = (u: number): string => `${Math.round(u * 100)}%`
export const perSecond = (n: number): string => (n >= 10 ? Math.round(n).toLocaleString('en-US') : String(Math.round(n * 100) / 100))
const duration = (ms: number | null): string => (ms === null ? 'never' : ms >= 1000 ? `${Math.round(ms / 100) / 10} s` : `${Math.round(ms)} ms`)

export function ProjectSimPanel({ inputs, graph, setup, result, onChange, onSelectService }: { inputs: readonly ServiceInput[]; graph: ProjectGraph; setup: SimulationSetup; result: ProjectSimulation; onChange: (setup: SimulationSetup) => void; onSelectService: (id: string) => void }) {
  const entries = entryPoints(inputs, graph)
  const [allTopics, setAllTopics] = useState(false)
  const setEntry = (at: number, patch: Partial<TrafficEntry>) => onChange({ ...setup, traffic: setup.traffic.map((t, i) => (i === at ? { ...t, ...patch } : t)) })
  const first = entries[0]
  const topics = graph.topics.map((t) => t.name).filter((name) => allTopics || result.topics.has(name) || setup.shares[name] !== undefined)

  if (!first) return <p style={panelNote}>No service here has an API to send traffic to.</p>
  return (
    <div data-testid="project-simulation">
      <h2 style={{ ...panelTitle, marginBottom: 4 }}>All services together</h2>
      <p style={{ ...panelNote, marginBottom: 14 }}>Your designs are only read, never changed.</p>

      <Section title="Traffic enters at">
        {setup.traffic.map((t, i) => (
          <div key={i} data-testid="traffic-entry" style={{ marginBottom: 10 }}>
            <div style={{ display: 'flex', gap: 6 }}>
              <select
                aria-label={`Entry ${i + 1}`}
                value={`${t.service} ${t.flow}`}
                onChange={(e) => {
                  const chosen = entries.flatMap((s) => s.flows.map((f) => ({ service: s.service, flow: f.id }))).find((x) => `${x.service} ${x.flow}` === e.target.value)
                  if (chosen) setEntry(i, chosen)
                }}
                style={{ ...input, flex: 1, minWidth: 0 }}
              >
                {entries.map((s) => <optgroup key={s.service} label={s.name}>{s.flows.map((f) => <option key={f.id} value={`${s.service} ${f.id}`}>{f.name}</option>)}</optgroup>)}
              </select>
              {setup.traffic.length > 1 && <button type="button" aria-label={`Remove entry ${i + 1}`} onClick={() => onChange({ ...setup, traffic: setup.traffic.filter((_, x) => x !== i) })} style={{ ...textButton, color: 'var(--color-muted)' }}><X size={14} /></button>}
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6, fontSize: 12, color: 'var(--color-muted)' }}>
              <input type="number" min={0} aria-label={`Requests per second at entry ${i + 1}`} value={t.ratePerSec} onChange={(e) => setEntry(i, { ratePerSec: Math.max(0, Number(e.target.value) || 0) })} style={{ ...input, width: 90 }} /> requests/s
            </label>
            {result.entries[i] && <Outcome entry={result.entries[i]!} />}
          </div>
        ))}
        <button type="button" onClick={() => onChange({ ...setup, traffic: [...setup.traffic, { service: first.service, flow: first.flows[0]!.id, ratePerSec: 100 }] })} style={{ ...textButton, display: 'flex', alignItems: 'center', gap: 4, padding: 0 }}><Plus size={13} /> Add traffic</button>
      </Section>

      <Section title="Services">
        {graph.services.map((s) => {
          const r = result.services.get(s.id)!
          return (
            <Service key={s.id} name={s.name} status={r.status} load={r.busiest?.utilization ?? null} parts={r.parts} onSelect={() => onSelectService(s.id)}>
              <label title={`Take ${s.name} down`} style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11.5, color: 'var(--color-muted)', cursor: 'pointer' }}>
                <input type="checkbox" aria-label={`Take ${s.name} down`} checked={setup.down.includes(s.id)} onChange={(e) => onChange({ ...setup, down: e.target.checked ? [...setup.down, s.id] : setup.down.filter((d) => d !== s.id) })} /> down
              </label>
            </Service>
          )
        })}
      </Section>

      {result.waiting.length > 0 && (
        <Section title="Messages waiting">
          {result.waiting.map((w) => (
            <p key={w.topic + w.service} style={{ ...panelNote, marginBottom: 4, color: '#fbbf24' }}>
              <Mono>{w.topic}</Mono> piles up by {perSecond(w.ratePerSec)} messages/s until {graph.services.find((s) => s.id === w.service)?.name} is back.
            </p>
          ))}
        </Section>
      )}

      {result.shared.length > 0 && (
        <Section title="Shared by the services">
          {result.shared.map((p) => <Part key={p.key} part={p} />)}
        </Section>
      )}

      {graph.topics.length > 0 && (
        <Section title="How often each message is sent">
          <p style={{ ...panelNote, marginBottom: 8 }}>The code shows every outcome, not how often it happens. A payment completes or fails: lower the one that is rare.</p>
          {topics.map((name) => (
            <label key={name} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 5 }}>
              <span style={{ flex: 1, minWidth: 0 }}><Mono>{name}</Mono></span>
              <span style={{ fontSize: 11, color: 'var(--color-subtle)' }}>{result.topics.has(name) ? `${perSecond(result.topics.get(name)!)}/s` : ''}</span>
              <input
                type="number" min={0} max={100} aria-label={`Share of ${name} in percent`} value={Math.round((setup.shares[name] ?? 1) * 1000) / 10}
                onChange={(e) => {
                  const share = Math.min(100, Math.max(0, Number(e.target.value) || 0)) / 100
                  const { [name]: _old, ...rest } = setup.shares
                  void _old
                  onChange({ ...setup, shares: share === 1 ? rest : { ...rest, [name]: share } })
                }}
                style={{ ...input, width: 58 }}
              />
              <span style={{ fontSize: 11.5, color: 'var(--color-muted)' }}>%</span>
            </label>
          ))}
          {!allTopics && topics.length < graph.topics.length && <button type="button" onClick={() => setAllTopics(true)} style={{ ...textButton, padding: 0 }}>Show all {graph.topics.length}</button>}
        </Section>
      )}

      <Section title="Good to know">
        {result.assumed > 0 && <p style={{ ...panelNote, marginBottom: 6, color: '#fbbf24' }}>{result.assumed} {result.assumed === 1 ? 'part still has' : 'parts still have'} default numbers, marked with *. Open the service to enter real ones.</p>}
        {result.notes.map((n) => <p key={n} style={{ ...panelNote, marginBottom: 6 }}>{n}</p>)}
        <p style={panelNote}>These are averages for steady traffic. Jobs, retries, and timeouts are not counted here.</p>
      </Section>
    </div>
  )
}

function Outcome({ entry }: { entry: EntryResult }) {
  if (entry.failure) return <p role="status" style={{ ...panelNote, marginTop: 6, color: '#f87171' }}>Every request fails: {entry.failure}</p>
  const short = entry.throughputRps < entry.ratePerSec * 0.9995
  return (
    <dl role="status" style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '3px 10px', margin: '8px 0 0', fontSize: 12 }}>
      <dt style={{ color: 'var(--color-muted)' }}>Handled</dt><dd style={{ margin: 0, color: short ? '#f87171' : undefined }}>{perSecond(entry.throughputRps)} of {perSecond(entry.ratePerSec)}/s</dd>
      <dt style={{ color: 'var(--color-muted)' }}>Answer after</dt><dd style={{ margin: 0, color: entry.latencyMs === null ? '#f87171' : undefined }}>{duration(entry.latencyMs)}</dd>
      <dt style={{ color: 'var(--color-muted)' }}>All done after</dt><dd style={{ margin: 0, color: entry.doneMs === null ? '#f87171' : undefined }}>{duration(entry.doneMs)}</dd>
    </dl>
  )
}

function Service({ name, status, load, parts, onSelect, children }: { name: string; status: ServiceStatus; load: number | null; parts: PartResult[]; onSelect: () => void; children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  const { color, label } = SERVICE_STATUS[status]
  const Arrow = open ? ChevronDown : ChevronRight
  return (
    <div data-testid="service-load" style={{ padding: '6px 0', borderBottom: '1px solid var(--color-line)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <button type="button" aria-expanded={open} aria-label={`Parts of ${name}`} disabled={parts.length === 0} onClick={() => setOpen(!open)} style={{ ...textButton, padding: 0, color: 'var(--color-muted)', opacity: parts.length ? 1 : 0.3 }}><Arrow size={14} /></button>
        <button type="button" onClick={onSelect} style={{ ...textButton, flex: 1, minWidth: 0, padding: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textAlign: 'left', color: 'var(--color-foreground)', fontSize: 12.5 }}>{name}</button>
        <span style={{ fontSize: 11.5, fontWeight: 600, color }}>{label}{load !== null && status !== 'down' ? ` ${percent(load)}` : ''}</span>
        {children}
      </div>
      {open && <div style={{ padding: '4px 0 2px 20px' }}>{parts.map((p) => <Part key={p.key} part={p} />)}</div>}
    </div>
  )
}

function Part({ part: { metrics: m, assumed } }: { part: PartResult }) {
  return (
    <div style={{ display: 'flex', gap: 8, padding: '2px 0', fontSize: 12 }}>
      <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{m.name}{assumed && <span title="Default numbers" style={{ color: '#fbbf24' }}> *</span>}</span>
      <span style={{ color: 'var(--color-subtle)' }}>{perSecond(m.arrivalRateRps)}/s</span>
      <span style={{ width: 42, textAlign: 'right', color: SERVICE_STATUS[m.status].color }}>{m.utilization === null ? '–' : percent(m.utilization)}</span>
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <section aria-label={title} style={{ marginBottom: 18 }}><h3 style={panelHeading}>{title}</h3>{children}</section>
}

function Mono({ children }: { children: React.ReactNode }) {
  return <span style={{ overflowWrap: 'anywhere', fontFamily: 'var(--font-mono)', fontSize: 11.5 }}>{children}</span>
}

const input: React.CSSProperties = { boxSizing: 'border-box', padding: '5px 7px', borderRadius: 7, border: '1px solid var(--color-line)', background: 'var(--color-surface)', color: 'var(--color-foreground)', fontFamily: 'var(--font-sans)', fontSize: 12 }
