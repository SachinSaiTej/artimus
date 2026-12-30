/** What a change affects, as a list: first what uses it, then what only notices later. */
import { useState } from 'react'
import { Radar } from 'lucide-react'
import type { AalFlow } from '@artimus/aal-spec'
import { badgeOf } from '../editor/ApisPanel'
import type { AffectedFlow, Impact } from './impact'
import { panelHeading, panelNote, panelTitle, rowButton, textButton } from './panel-styles'

export function ImpactButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} title="Show every API, job, and service that depends on it" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7, width: '100%', marginBottom: 14, padding: '7px 12px', borderRadius: 8, border: '1px solid var(--color-line)', background: 'var(--color-surface)', color: 'var(--color-foreground)', fontFamily: 'var(--font-sans)', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}>
      <Radar size={14} /> What does a change affect?
    </button>
  )
}

const MAX_METHODS = 8

export function ImpactList({ impact, nameOf, onOpen }: { impact: Impact; nameOf: (service: string) => string; onOpen: (service: string, flow: AalFlow) => void }) {
  const [allMethods, setAllMethods] = useState(false)
  const now = impact.flows.filter((f) => !f.later)
  const later = impact.flows.filter((f) => f.later)
  const methods = allMethods ? impact.methods : impact.methods.slice(0, MAX_METHODS)
  const nothing = impact.flows.length + impact.parts.length + impact.methods.length === 0
  return (
    <div data-testid="impact">
      <h2 style={{ ...panelTitle, overflowWrap: 'anywhere' }}>{impact.title}</h2>
      <p style={{ ...panelNote, margin: '3px 0 14px' }}>{nothing ? 'Nothing found that depends on it.' : summary(impact)}</p>
      {impact.parts.length > 0 && (
        <section style={{ marginBottom: 16 }}>
          <h3 style={panelHeading}>Affected parts</h3>
          {impact.parts.map((name, i) => <div key={i} style={{ padding: '3px 8px', fontSize: 12.5 }}>{name}</div>)}
        </section>
      )}
      <Flows title="Depends on it" flows={now} nameOf={nameOf} onOpen={onOpen} />
      {later.length > 0 && <Flows title="Notices later, through messages" flows={later} nameOf={nameOf} onOpen={onOpen} />}
      {impact.methods.length > 0 && (
        <section style={{ marginBottom: 16 }}>
          <h3 style={panelHeading}>Methods that end up in it</h3>
          {methods.map(({ unit, method }) => <div key={method.id} title={`${unit.file}:${method.line}`} style={{ padding: '3px 8px', overflowWrap: 'anywhere', fontFamily: 'var(--font-mono)', fontSize: 11.5 }}>{unit.name}.{method.name}()</div>)}
          {!allMethods && impact.methods.length > MAX_METHODS && <button type="button" onClick={() => setAllMethods(true)} style={{ ...textButton, paddingLeft: 8 }}>{impact.methods.length - MAX_METHODS} more</button>}
        </section>
      )}
      {impact.notes.map((note) => <p key={note} style={{ ...panelNote, marginBottom: 8, color: '#fbbf24' }}>{note}</p>)}
    </div>
  )
}

function summary({ flows, parts }: Impact): string {
  if (flows.length === 0) return parts.length > 0 ? 'Followed along the connections of the design.' : 'No API or job was found that leads to it.'
  const jobs = flows.filter((f) => f.flow.kind === 'schedule').length
  const messages = flows.filter((f) => f.flow.kind === 'message').length
  const count = (n: number, one: string, many: string) => (n > 0 ? [`${n} ${n === 1 ? one : many}`] : [])
  const services = new Set(flows.map((f) => f.service)).size
  return `${[...count(flows.length - jobs - messages, 'API', 'APIs'), ...count(messages, 'message handler', 'message handlers'), ...count(jobs, 'job', 'jobs')].join(', ')} in ${services} ${services === 1 ? 'service' : 'services'}.`
}

function Flows({ title, flows, nameOf, onOpen }: { title: string; flows: AffectedFlow[]; nameOf: (service: string) => string; onOpen: (service: string, flow: AalFlow) => void }) {
  if (flows.length === 0) return null
  const services = [...new Set(flows.map((f) => f.service))]
  return (
    <section style={{ marginBottom: 16 }}>
      <h3 style={panelHeading}>{title}</h3>
      {services.map((service) => (
        <div key={service} style={{ marginBottom: 8 }}>
          <div style={{ padding: '2px 8px', fontSize: 12, fontWeight: 600 }}>{nameOf(service)}</div>
          {flows.filter((f) => f.service === service).map(({ flow, why, possible }) => {
            const { badge, color } = badgeOf(flow)
            return (
              <button key={flow.id} type="button" title={flow.name} onClick={() => onOpen(service, flow)} style={{ ...rowButton, display: 'flex', alignItems: 'baseline', gap: 6 }}>
                <span style={{ width: 44, flexShrink: 0, fontFamily: 'var(--font-mono)', fontSize: 10, fontWeight: 800, color }}>{badge}</span>
                <span style={{ minWidth: 0, overflowWrap: 'anywhere', fontFamily: 'var(--font-mono)', fontSize: 11.5 }}>
                  {flow.path ?? flow.name.replace(/^consume /, '')}
                  <span style={{ display: 'block', fontFamily: 'var(--font-sans)', fontSize: 11, color: 'var(--color-muted)' }}>{possible ? `possibly: ${why}` : why}</span>
                </span>
              </button>
            )
          })}
        </div>
      ))}
    </section>
  )
}
