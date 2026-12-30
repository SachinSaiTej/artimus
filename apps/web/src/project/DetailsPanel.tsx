/**
 * The right side of the project view: every API and job of the shown services, or
 * the details of what is selected — a path across services, a topic, a service, or
 * a system outside the project.
 */
import { useMemo, useState } from 'react'
import { ArrowLeft, ExternalLink, ZoomIn } from 'lucide-react'
import type { AalFlow } from '@artimus/aal-spec'
import { badgeOf, CallsInOrder } from '../editor/ApisPanel'
import { SourceLine } from '../code/SourceLinks'
import { flowActions } from '../editor/flow-summary'
import type { Impact, ImpactTarget } from './impact'
import { ImpactButton, ImpactList } from './ImpactList'
import { neighboursOf, outsideNode, plainName, projectPath, serviceNode, topicNode, type ProjectGraph, type ProjectService, type ServiceCall, type Topic, type TopicEnd } from './project-graph'
import { panelHeading, panelNote, panelTitle, rowButton, textButton } from './panel-styles'

export type ProjectSelection = { kind: 'path'; service: string; flow: string } | { kind: 'node'; node: string } | { kind: 'impact'; target: ImpactTarget }

interface Actions {
  graph: ProjectGraph
  /** Worked out when that is what is selected. */
  impact: Impact | null
  colors: ReadonlyMap<string, string>
  hidden: ReadonlySet<string>
  onSelect: (selection: ProjectSelection | null) => void
  onSelectTopic: (topic: string) => void
  onOpenArchitecture: (id: string) => void
  /** Goes into the code of a service; undefined when it is not known. */
  zoomOf: (service: string) => (() => void) | undefined
  onSequence: (service: string, flow: AalFlow) => void
}

export function DetailsPanel({ selection, simulation, ...actions }: Actions & { selection: ProjectSelection | null; /** Shown instead of the list while simulating. */ simulation?: React.ReactNode }) {
  const details = selection && detailsOf(selection, actions)
  return (
    <aside aria-label="Details" style={{ width: 306, flexShrink: 0, overflowY: 'auto', padding: '14px 14px 20px', borderLeft: '1px solid var(--color-line)' }}>
      {details && (
        <button type="button" onClick={() => actions.onSelect(null)} style={{ ...textButton, display: 'flex', alignItems: 'center', gap: 4, padding: 0, marginBottom: 12 }}>
          <ArrowLeft size={13} /> {simulation ? 'Simulation' : 'All APIs and jobs'}
        </button>
      )}
      {/* Kept while details are open, so a search is still there on the way back. */}
      <div style={{ display: details ? 'none' : 'block' }}>
        {simulation || <FlowList {...actions} />}
      </div>
      {details}
    </aside>
  )
}

function detailsOf(selection: ProjectSelection, actions: Actions): React.ReactNode {
  const { graph } = actions
  if (selection.kind === 'impact') {
    return actions.impact && <ImpactList impact={actions.impact} nameOf={(id) => nameOf(graph, id)} onOpen={(service, flow) => actions.onSelect({ kind: 'path', service, flow: flow.id })} />
  }
  if (selection.kind === 'path') {
    const service = graph.services.find((s) => s.id === selection.service)
    const flow = service?.flows.find((f) => f.id === selection.flow)
    return service && flow ? <PathDetails {...actions} service={service} flow={flow} /> : null
  }
  const service = graph.services.find((s) => serviceNode(s.id) === selection.node)
  if (service) return <ServiceDetails {...actions} service={service} />
  const topic = graph.topics.find((t) => topicNode(t.name) === selection.node)
  if (topic) return <TopicDetails {...actions} topic={topic} />
  const system = graph.outside.find((o) => outsideNode(o.key) === selection.node)
  if (!system) return null
  return (
    <>
      <h2 style={panelTitle}>{system.name}</h2>
      <p style={{ ...panelNote, marginBottom: 14 }}>Outside this project.</p>
      <Section title="Used by">
        {system.usedBy.map((u) => (
          <div key={u.service + u.label} style={{ marginBottom: 6 }}>
            <ServiceLink {...actions} id={u.service} />
            <Mono>{u.label}</Mono>
          </div>
        ))}
      </Section>
    </>
  )
}

function FlowList({ graph, hidden, onSelect }: Actions) {
  const [query, setQuery] = useState('')
  const groups = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean)
    return graph.services
      .filter((s) => !hidden.has(s.id))
      .map((s) => ({ service: s, flows: s.flows.filter((f) => words.every((w) => `${s.name} ${f.name} ${f.kind === 'schedule' ? 'job' : ''} ${f.timing ?? ''}`.toLowerCase().includes(w))) }))
      .filter((g) => g.flows.length > 0)
  }, [graph, hidden, query])
  return (
    <>
      <h2 style={{ ...panelTitle, marginBottom: 4 }}>APIs and jobs</h2>
      <p style={{ ...panelNote, marginBottom: 10 }}>Pick one to see everything it sets off, across services.</p>
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search APIs, topics, and jobs…"
        aria-label="Search APIs and jobs"
        style={{ width: '100%', boxSizing: 'border-box', marginBottom: 12, padding: '7px 9px', borderRadius: 8, border: '1px solid var(--color-line)', background: 'var(--color-surface)', color: 'var(--color-foreground)', fontFamily: 'var(--font-sans)', fontSize: 12.5, outline: 'none' }}
      />
      {groups.length === 0 && <p style={panelNote}>{query.trim() ? `Nothing matches “${query.trim()}”.` : 'The services shown here have no APIs or jobs read from code.'}</p>}
      {groups.map(({ service, flows }) => (
        <Section key={service.id} title={service.name}>
          {flows.map((f) => (
            <FlowButton key={f.id} flow={f} onClick={() => onSelect({ kind: 'path', service: service.id, flow: f.id })} />
          ))}
        </Section>
      ))}
    </>
  )
}

function PathDetails({ service, flow, ...actions }: Actions & { service: ProjectService; flow: AalFlow }) {
  const { graph, hidden, onSelectTopic } = actions
  const path = useMemo(() => projectPath(graph, service.id, flow), [graph, service, flow])
  return (
    <div data-testid="project-path">
      <FlowTitle flow={flow} />
      <p style={{ ...panelNote, margin: '4px 0 14px' }}>
        {path.stages.length === 1 ? `Stays inside ${service.name}.` : `Reaches ${new Set(path.stages.map((s) => s.service)).size} services.`}
      </p>
      {flow.handler && <CallsInOrder onClick={() => actions.onSequence(service.id, flow)} />}
      <ol style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 14 }}>
        {path.stages.map((stage, i) => {
          const owner = graph.services.find((s) => s.id === stage.service)!
          const names = new Map(owner.parts.map((p) => [p.id, p.name]))
          const actionsOfStage = flowActions(stage.flow, (id) => names.get(id) ?? componentName(graph, stage.service, id))
          return (
            <li key={i} data-testid="path-stage" style={{ display: 'flex', gap: 9 }}>
              <span style={{ width: 16, flexShrink: 0, textAlign: 'right', fontSize: 11, lineHeight: '19px', color: 'var(--color-subtle)' }}>{i + 1}</span>
              <div style={{ minWidth: 0 }}>
                <ServiceLink {...actions} id={stage.service} note={hidden.has(stage.service) ? 'not shown' : undefined} />
                {stage.via &&
                  (stage.via.kind === 'topic' ? (
                    <div style={{ fontSize: 12, color: 'var(--color-muted)' }}>
                      receives <button type="button" onClick={() => onSelectTopic(stage.via!.label)} style={{ ...textButton, padding: 0, fontFamily: 'var(--font-mono)', fontSize: 11.5 }}>{stage.via.label}</button> from {nameOf(graph, stage.via.service)}
                    </div>
                  ) : (
                    <div style={{ fontSize: 12, color: 'var(--color-muted)' }}>
                      answers <Mono inline>{stage.flow.name}</Mono> for {nameOf(graph, stage.via.service)}
                    </div>
                  ))}
                <ul style={{ margin: '3px 0 0', padding: 0, listStyle: 'none', fontSize: 12.5, lineHeight: 1.5 }}>
                  {actionsOfStage.map((a) => <li key={a}>{a}</li>)}
                  {actionsOfStage.length === 0 && <li style={{ color: 'var(--color-subtle)' }}>No calls to other systems found</li>}
                </ul>
                {stage.flow.file && <SourceLine file={stage.flow.file} line={stage.flow.line} architecture={stage.service} />}
              </div>
            </li>
          )
        })}
      </ol>
      {path.gaps.length > 0 && (
        <div style={{ marginTop: 16 }}>
          <h3 style={{ ...panelHeading, color: '#fbbf24' }}>Could not follow</h3>
          {path.gaps.map((g) => <p key={g} style={{ ...panelNote, marginBottom: 4 }}>{g}</p>)}
        </div>
      )}
    </div>
  )
}

function TopicDetails({ topic, ...actions }: Actions & { topic: Topic }) {
  const end = (e: TopicEnd, i: number) => (
    <div key={i} style={{ marginBottom: 8 }}>
      <ServiceLink {...actions} id={e.service} note={e.linked ? 'linked by you' : undefined} />
      {e.flow && (
        <button type="button" onClick={() => actions.onSelect({ kind: 'path', service: e.service, flow: e.flow!.id })} style={{ ...textButton, display: 'block', padding: 0 }}>
          See what it does next
        </button>
      )}
      {e.file && <SourceLine file={e.file} line={e.line} within={e.in} architecture={e.service} />}
    </div>
  )
  return (
    <div data-testid="topic-details">
      <h2 style={{ ...panelTitle, overflowWrap: 'anywhere', fontFamily: 'var(--font-mono)' }}>{topic.name}</h2>
      <p style={{ ...panelNote, marginBottom: 14 }}>{topic.broker ? `Topic on ${topic.broker}` : 'Topic'}</p>
      <Section title="Published by">{topic.publishers.length ? topic.publishers.map(end) : <p style={panelNote}>Nobody in this project.</p>}</Section>
      <Section title="Consumed by">{topic.consumers.length ? topic.consumers.map(end) : <p style={panelNote}>Nobody in this project.</p>}</Section>
    </div>
  )
}

function ServiceDetails({ service, ...actions }: Actions & { service: ProjectService }) {
  const { graph, onSelect, onSelectTopic, onOpenArchitecture, zoomOf } = actions
  const zoom = zoomOf(service.id)
  const itself = (service.parts.find((p) => p.type === 'service' && plainName(p.name) === plainName(service.name)) ?? service.parts.find((p) => p.type === 'service'))?.id
  const topics = (side: 'publishers' | 'consumers') => graph.topics.filter((t) => t[side].some((e) => e.service === service.id))
  const calls = graph.calls.filter((c) => c.from === service.id)
  const callers = neighboursOf(graph, service.id).flatMap((n) => n.calls)
  const topicList = (list: Topic[]) => list.map((t) => (
    <button key={t.name} type="button" onClick={() => onSelectTopic(t.name)} style={{ ...rowButton, fontFamily: 'var(--font-mono)', fontSize: 11.5 }}>{t.name}</button>
  ))
  const callList = (list: ServiceCall[], other: 'from' | 'to') => list.map((c) => (
    <div key={c.from + c.to + c.label} style={{ marginBottom: 6 }}>
      <ServiceLink {...actions} id={c[other]} />
      <Mono>{c.flow?.name ?? c.label}</Mono>
    </div>
  ))
  return (
    <div data-testid="service-details">
      <h2 style={panelTitle}>{service.name}</h2>
      <button type="button" onClick={() => onOpenArchitecture(service.id)} style={{ display: 'flex', alignItems: 'center', gap: 6, margin: '10px 0 16px', padding: '7px 12px', borderRadius: 8, border: '1px solid var(--color-line)', background: 'var(--color-accent)', color: 'var(--color-accent-foreground)', fontFamily: 'var(--font-sans)', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}>
        <ExternalLink size={13} /> Open this service
      </button>
      {zoom && (
        <button type="button" onClick={zoom} style={{ display: 'flex', alignItems: 'center', gap: 6, margin: '-8px 0 16px', padding: '7px 12px', borderRadius: 8, border: '1px solid var(--color-line-strong)', background: 'transparent', color: 'var(--color-foreground)', fontFamily: 'var(--font-sans)', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}>
          <ZoomIn size={13} /> Look inside the code
        </button>
      )}
      {itself && <ImpactButton onClick={() => onSelect({ kind: 'impact', target: { service: service.id, component: itself } })} />}
      {service.parts.length > 0 && <Section title="Inside">{service.parts.map((p) => (
        <button key={p.id} type="button" title={`What does a change to ${p.name} affect?`} onClick={() => onSelect({ kind: 'impact', target: { service: service.id, component: p.id } })} style={{ ...rowButton, padding: '3px 8px' }}>{p.name}{p.note && <span style={{ color: 'var(--color-subtle)' }}> · {p.note}</span>}</button>
      ))}</Section>}
      {topics('publishers').length > 0 && <Section title="Publishes">{topicList(topics('publishers'))}</Section>}
      {topics('consumers').length > 0 && <Section title="Consumes">{topicList(topics('consumers'))}</Section>}
      {calls.length > 0 && <Section title="Calls">{callList(calls, 'to')}</Section>}
      {callers.length > 0 && <Section title="Called by">{callList(callers, 'from')}</Section>}
      {service.flows.length > 0 && <Section title="APIs and jobs">{service.flows.map((f) => <FlowButton key={f.id} flow={f} onClick={() => onSelect({ kind: 'path', service: service.id, flow: f.id })} />)}</Section>}
    </div>
  )
}

function nameOf(graph: ProjectGraph, service: string): string {
  return graph.services.find((s) => s.id === service)?.name ?? service
}

/** A component that is not one of the service's own parts: another service, an outside system, or the broker. */
function componentName(graph: ProjectGraph, service: string, component: string): string {
  return graph.componentNames.get(`${service} ${component}`) ?? component
}

function ServiceLink({ graph, colors, onSelect, id, note }: Actions & { id: string; note?: string }) {
  return (
    <span style={{ fontSize: 12.5 }}>
      <span aria-hidden style={{ display: 'inline-block', width: 8, height: 8, marginRight: 6, borderRadius: 3, background: colors.get(serviceNode(id)) }} />
      <button type="button" onClick={() => onSelect({ kind: 'node', node: serviceNode(id) })} style={{ ...textButton, padding: 0, color: 'var(--color-foreground)', fontSize: 12.5 }}>{nameOf(graph, id)}</button>
      {note && <span style={{ marginLeft: 6, fontSize: 11, color: 'var(--color-subtle)' }}>{note}</span>}
    </span>
  )
}

function FlowTitle({ flow }: { flow: AalFlow }) {
  const { badge, color } = badgeOf(flow)
  return (
    <h2 style={{ ...panelTitle, overflowWrap: 'anywhere', fontFamily: 'var(--font-mono)', fontSize: 13 }}>
      <span style={{ marginRight: 7, fontSize: 11, color }}>{badge}</span>
      {flow.path ?? flow.name}
    </h2>
  )
}

function FlowButton({ flow, onClick }: { flow: AalFlow; onClick: () => void }) {
  const { badge, color } = badgeOf(flow)
  return (
    <button type="button" title={flow.name} onClick={onClick} style={{ ...rowButton, display: 'flex', alignItems: 'baseline', gap: 6 }}>
      <span style={{ width: 44, flexShrink: 0, fontFamily: 'var(--font-mono)', fontSize: 10, fontWeight: 800, color }}>{badge}</span>
      <span style={{ overflowWrap: 'anywhere', fontFamily: 'var(--font-mono)', fontSize: 11.5 }}>
        {flow.path ?? flow.name.replace(/^consume /, '')}
        {flow.timing && <span style={{ display: 'block', fontFamily: 'var(--font-sans)', fontSize: 11, color: 'var(--color-muted)' }}>{flow.timing}</span>}
      </span>
    </button>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section style={{ marginBottom: 16 }}>
      <h3 style={panelHeading}>{title}</h3>
      {children}
    </section>
  )
}

function Mono({ children, inline }: { children: React.ReactNode; inline?: boolean }) {
  return <span style={{ display: inline ? 'inline' : 'block', overflowWrap: 'anywhere', fontFamily: 'var(--font-mono)', fontSize: 11.5, color: 'var(--color-muted)' }}>{children}</span>
}
