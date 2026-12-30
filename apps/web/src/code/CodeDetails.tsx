/** The right side of the code levels: find a class, or read about the selected class, method, or call. */
import { useMemo, useState } from 'react'
import { ArrowRight, ListOrdered } from 'lucide-react'
import type { AalFlow, CodeMethod, CodeUnit, CodeUnitRole } from '@artimus/aal-spec'
import { badgeOf } from '../editor/ApisPanel'
import { ImpactButton } from '../project/ImpactList'
import { panelHeading, panelNote, panelTitle, rowButton, textButton } from '../project/panel-styles'
import { ROLE_TITLE, signature, type CodeIndex } from './code-graph'
import { kindLabel, ROLE_COLOR } from './CodeNodes'
import { SourceLine } from './SourceLinks'

const ROLES: CodeUnitRole[] = ['entry', 'logic', 'data', 'outside', 'other']
const MINOR = { data: 'It only holds data.', config: 'It sets the program up.' }
const mono: React.CSSProperties = { overflowWrap: 'anywhere', fontFamily: 'var(--font-mono)', fontSize: 11.5 }

export interface CodeActions {
  index: CodeIndex
  architecture: string
  showMinor: boolean
  nameOf: (component: string) => string
  /** APIs and jobs a method handles. */
  flowsOf: (method: CodeMethod) => AalFlow[]
  onOpen: (unit: CodeUnit, method?: CodeMethod) => void
  onSequence: (flow: AalFlow) => void
  /** Shows what depends on it, on the diagram. */
  onImpact?: (unit: CodeUnit, method?: CodeMethod) => void
}

export function CodeFinder({ index, showMinor, onOpen, flows, onSequence }: CodeActions & { flows: AalFlow[] }) {
  const [query, setQuery] = useState('')
  const words = useMemo(() => query.toLowerCase().split(/\s+/).filter(Boolean), [query])
  const matches = (text: string) => words.every((w) => text.toLowerCase().includes(w))
  const units = index.service.units.filter((u) => showMinor || !u.minor || words.length > 0)
  const shown = units.map((unit) => ({ unit, methods: words.length === 0 || matches(unit.name) ? [] : unit.methods.filter((m) => !m.inherited && matches(`${unit.name} ${m.name}`)) })).filter(({ unit, methods }) => words.length === 0 || matches(unit.name) || methods.length > 0)
  const sequences = flows.filter((f) => words.length === 0 || matches(f.name))
  return (
    <>
      <h2 style={{ ...panelTitle, marginBottom: 4 }}>Inside the code</h2>
      <p style={{ ...panelNote, marginBottom: 10 }}>Double-click a box to go in. Esc goes back out.</p>
      <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a class, method, or API…" aria-label="Find a class, method, or API" style={{ width: '100%', boxSizing: 'border-box', marginBottom: 14, padding: '7px 9px', borderRadius: 8, border: '1px solid var(--color-line)', background: 'var(--color-surface)', color: 'var(--color-foreground)', fontFamily: 'var(--font-sans)', fontSize: 12.5 }} />
      {shown.length + sequences.length === 0 && <p style={panelNote}>Nothing matches “{query.trim()}”.</p>}
      {sequences.length > 0 && (
        <Section title="Calls in order">
          {sequences.map((f) => <SequenceButton key={f.id} flow={f} onClick={() => onSequence(f)} />)}
        </Section>
      )}
      {ROLES.map((role) => {
        const group = shown.filter(({ unit }) => unit.role === role)
        return group.length === 0 ? null : (
          <Section key={role} title={ROLE_TITLE[role]}>
            {group.map(({ unit, methods }) => (
              <div key={unit.id}>
                <button type="button" title={unit.file} onClick={() => onOpen(unit)} style={rowButton}><Dot role={role} />{unit.name}</button>
                {methods.map((m) => <button key={m.id} type="button" onClick={() => onOpen(unit, m)} style={{ ...rowButton, ...mono, paddingLeft: 26, color: 'var(--color-muted)' }}>{m.name}()</button>)}
              </div>
            ))}
          </Section>
        )
      })}
      {index.service.dropped && <p style={panelNote}>{index.service.dropped} more classes were left out because there are too many.</p>}
    </>
  )
}

export function UnitDetails({ unit, onZoom, ...actions }: CodeActions & { unit: CodeUnit; onZoom?: () => void }) {
  const { index, architecture, showMinor, onOpen, onImpact } = actions
  const below = index.service.units.filter((u) => u.bases?.some((b) => b.unit === unit.id))
  const methods = unit.methods.filter((m) => showMinor || !m.minor)
  const link = (u: CodeUnit) => <button key={u.id} type="button" onClick={() => onOpen(u)} style={rowButton}><Dot role={u.role} />{u.name}</button>
  return (
    <div data-testid="unit-details">
      <h2 style={{ ...panelTitle, overflowWrap: 'anywhere' }}>{unit.name}</h2>
      <p style={{ ...panelNote, margin: '2px 0 4px' }}>{kindLabel(unit)} · {unit.role === 'other' ? 'the code does not show what it is for' : ROLE_TITLE[unit.role]}{unit.minor ? `. ${MINOR[unit.minor]}` : ''}</p>
      <div style={{ marginBottom: 14 }}><SourceLine file={unit.file} line={unit.kind === 'file' ? undefined : unit.line} architecture={architecture} /></div>
      {onZoom && <button type="button" onClick={onZoom} style={primary}>Zoom in <ArrowRight size={13} /></button>}
      {onImpact && <ImpactButton onClick={() => onImpact(unit)} />}
      {unit.bases && (
        <Section title={unit.kind === 'interface' ? 'Extends' : 'Extends or implements'}>
          {unit.bases.map((b) => {
            const own = b.unit ? index.units.get(b.unit) : undefined
            return own ? link(own) : <div key={b.name} style={{ padding: '3px 8px', fontSize: 12.5, color: 'var(--color-muted)' }}>{b.name}</div>
          })}
        </Section>
      )}
      {below.length > 0 && <Section title={unit.kind === 'interface' ? 'Implemented by' : 'Extended by'}>{below.map(link)}</Section>}
      {methods.length > 0 && (
        <Section title={unit.kind === 'file' ? 'Functions' : 'Methods'}>
          {methods.map((m) => <button key={m.id} type="button" onClick={() => onOpen(unit, m)} style={{ ...rowButton, ...mono }}>{signature(m)}</button>)}
        </Section>
      )}
    </div>
  )
}

export function MethodDetails({ unit, method, ...actions }: CodeActions & { unit: CodeUnit; method: CodeMethod }) {
  const { index, architecture, showMinor, nameOf, flowsOf, onOpen, onSequence, onImpact } = actions
  const flows = flowsOf(method)
  const callers = index.callers.get(method.id) ?? []
  const calls = method.calls.filter((c) => showMinor || c.reach || c.gap || c.to?.some((id) => !index.methods.get(id)!.method.minor))
  const target = (id: string) => {
    const ref = index.methods.get(id)!
    return <button key={id} type="button" onClick={() => onOpen(ref.unit, ref.method)} style={{ ...textButton, ...mono, display: 'block', padding: 0, textAlign: 'left' }}>{ref.unit === unit ? '' : `${ref.unit.name}.`}{ref.method.name}()</button>
  }
  return (
    <div data-testid="method-details">
      <h2 style={{ ...panelTitle, ...mono, fontSize: 13, lineHeight: 1.5 }}>{signature(method)}</h2>
      <div style={{ margin: '4px 0 14px' }}>
        <SourceLine file={unit.file} line={method.line} architecture={architecture} />
        {method.inherited && <p style={{ ...panelNote, marginTop: 4 }}>Comes with the library class that {unit.name} extends, so it has no code of its own here.</p>}
        {method.abstract && <p style={{ ...panelNote, marginTop: 4 }}>Declared here without a body.</p>}
      </div>
      {onImpact && <ImpactButton onClick={() => onImpact(unit, method)} />}
      {flows.length > 0 && (
        <Section title="Handles">
          {flows.map((f) => <SequenceButton key={f.id} flow={f} onClick={() => onSequence(f)} />)}
        </Section>
      )}
      <Section title="Calls, in order">
        {calls.length === 0 && <p style={panelNote}>Nothing in this program or outside it.</p>}
        <ol style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 9 }}>
          {calls.map((c, i) => (
            <li key={i} style={{ display: 'flex', gap: 9 }}>
              <span style={{ width: 16, flexShrink: 0, textAlign: 'right', fontSize: 11, lineHeight: '17px', color: 'var(--color-subtle)' }}>{i + 1}</span>
              <div style={{ minWidth: 0 }}>
                {(c.to?.length ?? 0) > 1 && <div style={{ fontSize: 11.5, color: 'var(--color-muted)' }}>one of</div>}
                {c.to?.map(target)}
                {c.reach && <div style={{ fontSize: 12.5 }}>{nameOf(c.reach.component)} <span style={{ ...mono, color: 'var(--color-muted)' }}>{c.reach.label}</span></div>}
                {c.gap && <div style={{ fontSize: 12, color: '#fbbf24' }}>Could not follow <span style={mono}>{c.gap}</span></div>}
                <SourceLine file={unit.file} line={c.line} architecture={architecture} />
              </div>
            </li>
          ))}
        </ol>
      </Section>
      <Section title="Called by">
        {callers.length === 0 && <p style={panelNote}>{method.entry ? 'Only from outside, through what it handles.' : 'No call found in this program.'}</p>}
        {callers.map((c, i) => (
          <div key={i} style={{ marginBottom: 7 }}>
            <button type="button" onClick={() => onOpen(c.unit, c.method)} style={{ ...textButton, ...mono, padding: 0, textAlign: 'left' }}>{c.unit === unit ? '' : `${c.unit.name}.`}{c.method.name}()</button>
            {c.oneOf && <span style={{ marginLeft: 6, fontSize: 11, color: 'var(--color-subtle)' }}>possibly</span>}
            <SourceLine file={c.unit.file} line={c.line} architecture={architecture} />
          </div>
        ))}
      </Section>
    </div>
  )
}

export function SequenceButton({ flow, onClick }: { flow: AalFlow; onClick: () => void }) {
  const { badge, color } = badgeOf(flow)
  return (
    <button type="button" title={`Show the calls of ${flow.name} in order`} onClick={onClick} style={{ ...rowButton, display: 'flex', alignItems: 'baseline', gap: 7 }}>
      <ListOrdered size={13} color="var(--color-subtle)" style={{ flexShrink: 0, alignSelf: 'center' }} />
      <span style={{ flexShrink: 0, fontFamily: 'var(--font-mono)', fontSize: 10, fontWeight: 800, color }}>{badge}</span>
      <span style={mono}>{flow.path ?? flow.name.replace(/^consume /, '')}</span>
    </button>
  )
}

export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section style={{ marginBottom: 16 }}>
      <h3 style={panelHeading}>{title}</h3>
      {children}
    </section>
  )
}

function Dot({ role }: { role: CodeUnitRole }) {
  return <span aria-hidden style={{ display: 'inline-block', width: 8, height: 8, marginRight: 8, borderRadius: 3, background: ROLE_COLOR[role] }} />
}

const primary: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 6, marginBottom: 16, padding: '7px 12px', borderRadius: 8, border: '1px solid var(--color-line)', background: 'var(--color-accent)', color: 'var(--color-accent-foreground)', fontFamily: 'var(--font-sans)', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }
