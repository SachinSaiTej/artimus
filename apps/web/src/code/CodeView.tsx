/**
 * Zooms from the system diagram into the code: a service, a class, a method, and
 * the calls behind an API. Lies on top of the diagram, which stays as it was, so
 * going back out needs nothing restored. View-only, and only for designs made from code.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import type { Viewport } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { readFlows, type AalFlow, type CodeMethod, type CodeUnit } from '@artimus/aal-spec'
import { PALETTE } from '../project/colors'
import { panelHeading, panelNote, panelTitle, textButton } from '../project/panel-styles'
import type { ProjectGraph } from '../project/project-graph'
import { codeOf, indexOf, serviceView, unitNode, unitView, type CodeNode } from './code-graph'
import { CodeCanvas } from './CodeCanvas'
import { CodeFinder, MethodDetails, UnitDetails, type CodeActions } from './CodeDetails'
import { codePath, depthOf, outOf, type CodeLocation } from './location'
import { buildSequence, type Participant, type SequenceSource } from './sequence'
import { SequenceDiagram } from './SequenceDiagram'
import { SourceLine, useSourceLinks } from './SourceLinks'

export interface CodeViewProps {
  at: CodeLocation
  /** Every service of the project, for calls that leave this one. */
  sources: readonly SequenceSource[]
  graph: ProjectGraph
  /** Name of the diagram underneath. */
  root: string
  /** Null goes back to the diagram. */
  onGo: (to: CodeLocation | null) => void
}

export function CodeView({ at, sources, graph, root, onGo }: CodeViewProps) {
  const [showMinor, setShowMinor] = useState(false)
  const [selected, setSelected] = useState<{ level: string; node: string; left?: boolean } | null>(null)
  const [message, setMessage] = useState<{ level: string; index: number } | null>(null)
  const viewports = useRef(new Map<string, Viewport>())
  const links = useSourceLinks()

  // The class view is one level, whichever of its methods is chosen.
  const level = codePath(at.view === 'code' && at.method ? { ...at, method: undefined } : at)
  const source = sources.find((s) => s.id === at.architecture)
  const flows = useMemo(() => (source ? readFlows(source.aal) : []), [source])
  const flow = at.view === 'sequence' ? flows.find((f) => f.id === at.flow) : undefined
  const component = at.view === 'code' ? at.component : (flow?.handler?.component ?? flow?.entry)
  const service = source && component ? codeOf(source.aal, component) : undefined
  const index = service && indexOf(service)
  const unit = at.view === 'code' && at.unit ? index?.units.get(at.unit) : undefined
  const method = at.view === 'code' && at.method ? unit?.methods.find((m) => m.id === at.method) : undefined
  const missing = !source || !index || (at.view === 'sequence' ? !flow : Boolean((at.unit && !unit) || (at.method && !method)))

  // Where this place was reached from, to go back out of a sequence to it.
  const previous = useRef<CodeLocation | null>(null)
  const before = useRef<CodeLocation | null>(null)
  const depth = useRef(0)
  const path = codePath(at)
  const lastPath = useRef('')
  if (lastPath.current !== path) {
    before.current = previous.current
    previous.current = at
    lastPath.current = path
  }
  const inward = depthOf(at) >= depth.current
  useEffect(() => {
    depth.current = depthOf(at)
  })

  const goOut = useCallback(() => {
    if (at.view === 'sequence') return onGo(before.current?.view === 'code' ? before.current : null)
    const to = outOf(at)
    // The class just left stays marked, so the eye finds it again.
    if (to?.view === 'code' && !to.unit && at.unit) setSelected({ level: codePath(to), node: unitNode(at.unit), left: true })
    onGo(to)
  }, [at, onGo])

  const chosen = selected?.level === level ? selected.node : undefined
  /** Only a box the user picked is let go by Esc; the mark of the class just left is not in the way. */
  const picked = chosen !== undefined && !selected?.left
  const chosenMessage = message?.level === level ? message.index : null
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)
      if (document.querySelector('dialog[open]')) return
      // The diagram underneath must not react to keys pressed up here: undo, delete, duplicate.
      const shortcut = (e.metaKey || e.ctrlKey) && /^[zyd]$/i.test(e.key)
      if (shortcut || /^(Escape|Delete|Backspace)$/.test(e.key)) e.stopImmediatePropagation()
      if (e.key !== 'Escape') return
      e.preventDefault()
      if (typing) (e.target as HTMLElement).blur()
      else if (picked) setSelected(null)
      else if (chosenMessage !== null) setMessage(null)
      else goOut()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [goOut, picked, chosenMessage])

  const picture = useMemo(() => (!index || at.view !== 'code' ? null : unit ? unitView(index, unit, showMinor || Boolean(method?.minor)) : serviceView(index, showMinor)), [index, at.view, unit, showMinor, method])
  const sequence = useMemo(() => (flow && source ? buildSequence(sources, graph, source.id, flow, showMinor) : null), [flow, source, sources, graph, showMinor])

  const openUnit = useCallback(
    (u: CodeUnit, m?: CodeMethod) => {
      if (component) onGo({ view: 'code', architecture: at.architecture, component, unit: u.id, ...(m ? { method: m.id } : {}) })
    },
    [onGo, at.architecture, component],
  )
  const openSequence = useCallback((f: AalFlow) => onGo({ view: 'sequence', architecture: at.architecture, flow: f.id }), [onGo, at.architecture])
  const componentOf = useCallback((id: string) => source?.aal.components.find((c) => c.id === id), [source])
  const systemOf = useCallback((id: string) => ({ name: componentOf(id)?.name ?? id, type: componentOf(id)?.type ?? 'service' }), [componentOf])
  const zoomOf = useCallback(
    (node: CodeNode): (() => void) | undefined => {
      if (node.kind === 'unit') return () => openUnit(node.unit)
      if (node.kind !== 'system' || !source) return undefined
      const other = graph.references.get(`${source.id} ${node.component}`)
      const target = other ? sources.find((s) => s.id === other) : source
      const inside = target && entryComponent(target, other ? undefined : node.component)
      return inside ? () => onGo({ view: 'code', architecture: target.id, component: inside }) : undefined
    },
    [openUnit, source, sources, graph, onGo],
  )

  const crumbs: { label: string; to: CodeLocation | null }[] = [{ label: root, to: null }]
  if (source && component) {
    const base = { view: 'code' as const, architecture: source.id, component }
    crumbs.push({ label: systemOf(component).name, to: base })
    if (flow) crumbs.push({ label: flow.name, to: at })
    if (unit) crumbs.push({ label: unit.name, to: { ...base, unit: unit.id } })
    if (method) crumbs.push({ label: `${method.name}()`, to: at })
  }

  const actions: CodeActions | null = index
    ? {
        index,
        architecture: at.architecture,
        showMinor,
        nameOf: (id) => systemOf(id).name,
        flowsOf: (m) => flows.filter((f) => f.handler?.method === m.id && index.service.components.includes(f.handler.component)),
        onOpen: openUnit,
        onSequence: openSequence,
      }
    : null
  const selectedNode = picture?.nodes.find((n) => n.id === chosen)
  const colorOf = (id: string) => PALETTE[Math.max(0, sources.findIndex((s) => s.id === id)) % PALETTE.length]!
  const openParticipant = (p: Participant): void => {
    if (p.unit && p.architecture && p.component) onGo({ view: 'code', architecture: p.architecture, component: p.component, unit: p.unit.id })
  }
  const folder = links?.folderOf(at.architecture)

  return (
    <div role="region" aria-label="Code" style={{ position: 'absolute', inset: 0, zIndex: 40, display: 'flex', flexDirection: 'column', background: 'var(--color-background)', color: 'var(--color-foreground)', fontFamily: 'var(--font-sans)' }}>
      <header style={{ display: 'flex', alignItems: 'center', gap: 10, height: 52, flexShrink: 0, padding: '0 14px', borderBottom: '1px solid var(--color-line)' }}>
        <button type="button" onClick={goOut} title="Zoom out (Esc)" style={barButton}><ChevronLeft size={15} /> Back</button>
        <nav aria-label="Breadcrumbs" style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0, overflow: 'hidden' }}>
          {crumbs.map((c, i) => {
            const last = i === crumbs.length - 1
            const style: React.CSSProperties = { minWidth: 0, maxWidth: 300, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', padding: '4px 5px', fontSize: 13, fontWeight: last ? 650 : 500, color: last ? 'var(--color-foreground)' : 'var(--color-muted)' }
            return (
              <span key={i} style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: last ? 60 : 0 }}>
                {i > 0 && <ChevronRight size={13} color="var(--color-subtle)" style={{ flexShrink: 0 }} />}
                {last ? <span aria-current="page" title={c.label} style={style}>{c.label}</span> : <button type="button" title={c.label} onClick={() => onGo(c.to)} style={{ ...textButton, ...style }}>{c.label}</button>}
              </span>
            )
          })}
        </nav>
        <div style={{ flex: 1 }} />
        {!missing && (
          <label title="Classes that only hold data, configuration, and getters, setters, and the like" style={{ display: 'flex', alignItems: 'center', gap: 7, flexShrink: 0, fontSize: 12.5, color: 'var(--color-muted)', cursor: 'pointer' }}>
            <input type="checkbox" checked={showMinor} onChange={(e) => setShowMinor(e.target.checked)} />
            Show data classes, getters, and config{picture && picture.hidden > 0 ? ` (${picture.hidden})` : ''}
          </label>
        )}
        <button type="button" onClick={() => onGo(null)} aria-label="Close" title="Back to the diagram" style={{ ...barButton, padding: 6 }}><X size={15} /></button>
      </header>
      {missing ? (
        <div role="status" style={{ margin: 'auto', maxWidth: 420, textAlign: 'center', fontSize: 13, lineHeight: 1.6, color: 'var(--color-muted)' }}>
          This place in the code was not found. The design may have been made before Artimus could look inside services, or the code has changed. Run <code style={{ fontFamily: 'var(--font-mono)' }}>npm run ingest</code> again and import the new file.
        </div>
      ) : (
        <div key={level} className={inward ? 'code-level-in' : 'code-level-out'} style={{ display: 'flex', flex: 1, minHeight: 0 }}>
          {picture && (
            <div style={{ position: 'relative', flex: 1, minWidth: 0, background: 'var(--color-canvas)' }}>
              <CodeCanvas
                picture={picture}
                selected={chosen}
                method={method?.id}
                viewport={viewports.current.get(level)}
                onViewport={(v) => viewports.current.set(level, v)}
                systemOf={systemOf}
                zoomOf={zoomOf}
                onSelect={(node) => {
                  setSelected(node ? { level, node: node.id } : null)
                  if (!node && method) onGo(outOf(at))
                }}
                onMethod={(id) => {
                  setSelected(null)
                  if (at.view === 'code') onGo(id === at.method ? outOf(at) : { ...at, method: id })
                }}
              />
            </div>
          )}
          {sequence && <SequenceDiagram sequence={sequence} selected={chosenMessage} serviceOf={(id) => sources.find((s) => s.id === id)?.name ?? id} colorOf={colorOf} onSelect={(i) => setMessage(i === null ? null : { level, index: i })} onOpen={openParticipant} />}
          <aside aria-label="Code details" style={{ width: 312, flexShrink: 0, display: 'flex', flexDirection: 'column', borderLeft: '1px solid var(--color-line)' }}>
            <div style={{ flex: 1, overflowY: 'auto', padding: '14px 14px 20px' }}>
              {actions && (selectedNode?.kind === 'unit' ? (
                <UnitDetails {...actions} unit={selectedNode.unit} onZoom={zoomOf(selectedNode)} />
              ) : selectedNode?.kind === 'system' ? (
                <SystemDetails name={systemOf(selectedNode.component).name} index={index!} component={selectedNode.component} onOpen={openUnit} onZoom={zoomOf(selectedNode)} />
              ) : unit && method ? (
                <MethodDetails {...actions} unit={unit} method={method} />
              ) : unit ? (
                <UnitDetails {...actions} unit={unit} />
              ) : sequence && flow ? (
                <SequenceDetails sequence={sequence} flow={flow} selected={chosenMessage} onOpen={openParticipant} />
              ) : (
                <CodeFinder {...actions} flows={flows.filter((f) => f.handler && index!.service.components.includes(f.handler.component))} />
              ))}
            </div>
            {links && (
              <footer style={{ padding: '9px 14px', borderTop: '1px solid var(--color-line)', fontSize: 11.5, lineHeight: 1.5, color: 'var(--color-subtle)' }}>
                {folder ? <span style={{ overflowWrap: 'anywhere' }}>Code in {folder} </span> : 'Line numbers open in VS Code. '}
                <button type="button" onClick={() => links.ask(at.architecture)} style={{ ...textButton, padding: 0, fontSize: 11.5 }}>{folder ? 'Change' : 'Set the folder'}</button>
              </footer>
            )}
          </aside>
        </div>
      )}
    </div>
  )
}

/** The component whose code to show: the given one, or the only service of a design. */
export function entryComponent(source: SequenceSource, component?: string): string | undefined {
  if (component) return codeOf(source.aal, component) ? component : undefined
  const flow = readFlows(source.aal).find((f) => f.handler && codeOf(source.aal, f.handler.component))
  return flow?.handler?.component ?? source.aal.components.find((c) => codeOf(source.aal, c.id))?.id
}

function SystemDetails({ name, index, component, onOpen, onZoom }: { name: string; index: ReturnType<typeof indexOf>; component: string; onOpen: CodeActions['onOpen']; onZoom?: () => void }) {
  const uses = [...index.methods.values()].flatMap((ref) => ref.method.calls.filter((c) => c.reach?.component === component).map((c) => ({ ...ref, label: c.reach!.label })))
  return (
    <>
      <h2 style={panelTitle}>{name}</h2>
      <p style={{ ...panelNote, marginBottom: 14 }}>Outside this service.</p>
      {onZoom && <button type="button" onClick={onZoom} style={{ ...barButton, marginBottom: 16 }}>Look inside {name}</button>}
      <h3 style={panelHeading}>Used by</h3>
      {uses.map((u, i) => (
        <div key={i} style={{ marginBottom: 7 }}>
          <button type="button" onClick={() => onOpen(u.unit, u.method)} style={{ ...textButton, padding: 0, overflowWrap: 'anywhere', textAlign: 'left', fontFamily: 'var(--font-mono)', fontSize: 11.5 }}>{u.unit.name}.{u.method.name}()</button>
          <div style={{ overflowWrap: 'anywhere', fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--color-subtle)' }}>{u.label}</div>
        </div>
      ))}
    </>
  )
}

function SequenceDetails({ sequence, flow, selected, onOpen }: { sequence: ReturnType<typeof buildSequence>; flow: AalFlow; selected: number | null; onOpen: (p: Participant) => void }) {
  const message = selected === null ? undefined : sequence.messages[selected]
  if (message) {
    const from = sequence.participants.find((p) => p.id === message.from)!
    const to = sequence.participants.find((p) => p.id === message.to)!
    return (
      <div data-testid="message-details">
        <h2 style={{ ...panelTitle, overflowWrap: 'anywhere', fontFamily: 'var(--font-mono)', fontSize: 13 }}>{message.label}</h2>
        <p style={{ ...panelNote, margin: '4px 0 6px', color: 'var(--color-foreground)' }}>{from === to ? from.name : `${from.name} → ${to.name}`}</p>
        {message.oneOf && <p style={{ ...panelNote, marginBottom: 6 }}>One of {message.oneOf.of} implementations. The code does not say which one runs.</p>}
        {message.async && <p style={{ ...panelNote, marginBottom: 6 }}>Does not wait for the result.</p>}
        {message.repeated && <p style={{ ...panelNote, marginBottom: 6 }}>What it does is shown at its first call, further up.</p>}
        {message.gap && <p style={{ ...panelNote, marginBottom: 6, color: '#fbbf24' }}>The code does not show where this call goes.</p>}
        {message.file && <SourceLine file={message.file} line={message.line} architecture={message.architecture} />}
        {to.unit && <button type="button" onClick={() => onOpen(to)} style={{ ...barButton, marginTop: 14 }}>Zoom into {to.name}</button>}
      </div>
    )
  }
  const services = new Set(sequence.participants.flatMap((p) => p.architecture ?? [])).size
  return (
    <div>
      <h2 style={{ ...panelTitle, overflowWrap: 'anywhere', fontFamily: 'var(--font-mono)', fontSize: 13 }}>{flow.name}</h2>
      <p style={{ ...panelNote, margin: '4px 0 12px', color: 'var(--color-foreground)' }}>{sequence.messages.length} calls in {services} service{services === 1 ? '' : 's'}.</p>
      <p style={{ ...panelNote, marginBottom: 14 }}>Read from the code, not recorded while it ran: every branch is listed, also those that exclude each other. Dashed lines do not wait for a result, or are one of several possibilities.</p>
      {sequence.cut && <p role="status" style={{ ...panelNote, marginBottom: 14, color: '#fbbf24' }}>Only the first {sequence.messages.length} calls are shown.</p>}
      {sequence.gaps.length > 0 && (
        <>
          <h3 style={{ ...panelHeading, color: '#fbbf24' }}>Could not follow</h3>
          {sequence.gaps.map((g) => <p key={g} style={{ ...panelNote, marginBottom: 6, overflowWrap: 'anywhere' }}>{g}</p>)}
        </>
      )}
    </div>
  )
}

const barButton: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0, padding: '6px 11px', borderRadius: 8, border: '1px solid var(--color-line)', background: 'var(--color-surface)', color: 'var(--color-muted)', fontFamily: 'var(--font-sans)', fontSize: 12.5, cursor: 'pointer' }
