/**
 * All services of one project in one picture: who publishes and consumes each
 * topic, who calls whose API, and what an API or job sets off across services.
 * Always worked out from the services themselves, so there is nothing to edit here:
 * boxes can be moved, and a design is changed inside its service.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  applyNodeChanges,
  Background,
  BackgroundVariant,
  Controls,
  MarkerType,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Edge,
  type NodeChange,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { Activity, ChevronLeft, Network, Workflow } from 'lucide-react'
import type { Architecture, ArtimusRepository, ProjectViewSettings } from '../persistence/repository'
import { buildProjectGraph, projectPath, serviceNode, topicNode } from './project-graph'
import { impactOf } from './impact'
import { busiestEntry, simulateProject } from './project-simulation'
import { perSecond, ProjectSimPanel, SERVICE_STATUS, type SimulationSetup } from './ProjectSimPanel'
import { around, facingSides, nodeSize, visibleGraph } from './visible-graph'
import { boxColors, NEUTRAL } from './colors'
import { ProjectNodeView, type ProjectNode } from './ProjectNodes'
import { ServicesPanel } from './ServicesPanel'
import { DetailsPanel, type ProjectSelection } from './DetailsPanel'
import { CodeView, entryComponent } from '../code/CodeView'
import type { CodeLocation } from '../code/location'
import { SourceLinksProvider } from '../code/SourceLinks'
import { CommandButton, CommandPalette } from '../commands/CommandPalette'
import { openCommands, type Command } from '../commands/commands'

const nodeTypes = { project: ProjectNodeView }
type Positions = Record<string, { x: number; y: number }>

export function ProjectView(props: { repo: ArtimusRepository; projectId: string; code?: CodeLocation; onCode: (to: CodeLocation | null) => void; onBack: () => void; onOpenArchitecture: (id: string) => void; onOpenProject: (id: string) => void }) {
  return (
    <ReactFlowProvider>
      <ProjectCanvas {...props} />
    </ReactFlowProvider>
  )
}

function ProjectCanvas({ repo, projectId, code, onCode, onBack, onOpenArchitecture, onOpenProject }: Parameters<typeof ProjectView>[0]) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading')
  const [name, setName] = useState('')
  const [architectures, setArchitectures] = useState<Architecture[]>([])
  const [view, setView] = useState<ProjectViewSettings>({})
  const [saveFailed, setSaveFailed] = useState(false)
  const [selection, setSelection] = useState<ProjectSelection | null>(null)
  const { fitView } = useReactFlow()

  useEffect(() => {
    let cancelled = false
    Promise.all([repo.getProject(projectId), repo.listArchitectures(projectId)])
      .then(([project, list]) => {
        if (cancelled) return
        if (!project) return setStatus('missing')
        setName(project.name)
        setView(project.view ?? {})
        setArchitectures([...list].sort((a, b) => a.name.localeCompare(b.name)))
        setStatus('ready')
      })
      .catch((error: unknown) => {
        console.error('[project] load failed', error)
        if (!cancelled) setStatus('error')
      })
    return () => {
      cancelled = true
    }
  }, [repo, projectId])

  const viewRef = useRef(view)
  useEffect(() => {
    viewRef.current = view
  }, [view])
  const changeView = useCallback(
    (change: Partial<ProjectViewSettings>) => {
      const next = { ...viewRef.current, ...change }
      viewRef.current = next
      setView(next)
      repo.saveProjectView(projectId, next).then(
        () => setSaveFailed(false),
        (error: unknown) => {
          console.error('[project] saving the view failed', error)
          setSaveFailed(true)
        },
      )
    },
    [repo, projectId],
  )

  const graph = useMemo(() => buildProjectGraph(architectures, view.links), [architectures, view.links])
  const colors = useMemo(() => boxColors(graph), [graph])
  const hidden = useMemo(() => new Set(view.hidden), [view.hidden])
  const expanded = useMemo(() => new Set(view.expanded), [view.expanded])
  const allShown = !graph.services.some((s) => hidden.has(s.id))
  const visible = useMemo(() => visibleGraph(graph, hidden, view.neighbours ?? false), [graph, hidden, view.neighbours])

  // A selection of services gets its own arrangement; the full picture keeps its own.
  const positionsKey = allShown ? 'positions' : 'selectionPositions'
  const saved = view[positionsKey]
  const [arranged, setArranged] = useState<Positions | null>(null)
  useEffect(() => {
    let cancelled = false
    import('@artimus/layout')
      .then(({ computeLayout }) =>
        computeLayout(
          { components: visible.nodes, connections: visible.edges },
          { sizes: Object.fromEntries(visible.nodes.map((n) => [n.id, nodeSize(n, n.kind === 'service' && expanded.has(n.service.id))])), direction: 'DOWN', nodeSpacing: 28, layerSpacing: 48 },
        ),
      )
      .then((positions) => {
        if (!cancelled) setArranged(positions)
      })
      .catch((error: unknown) => {
        console.error('[project] layout failed', error)
        if (!cancelled) setStatus('error')
      })
    return () => {
      cancelled = true
    }
  }, [visible, expanded])

  // Kept while the view is open, so it is still there after a look at the details.
  const [simulating, setSimulating] = useState(false)
  const [setup, setSetup] = useState<SimulationSetup | null>(null)
  const toggleSimulation = () => {
    setSelection(null)
    setSimulating(!simulating)
    if (setup || simulating) return
    const entry = busiestEntry(architectures, graph)
    setSetup({ traffic: entry ? [{ ...entry, ratePerSec: 100 }] : [], down: [], shares: {} })
  }
  const simulation = useMemo(() => (simulating && setup ? simulateProject(architectures, graph, setup.traffic, new Set(setup.down), setup.shares) : null), [simulating, setup, architectures, graph])
  const impact = useMemo(() => (selection?.kind === 'impact' ? impactOf(architectures, graph, selection.target) : null), [selection, architectures, graph])
  const highlighted = useMemo(() => {
    if (!selection) return simulation && { nodes: new Set([...simulation.nodes, ...(setup?.down ?? []).map(serviceNode)]), edges: simulation.edges }
    if (selection.kind === 'impact') return impact && { nodes: impact.projectNodes, edges: impact.projectEdges }
    if (selection.kind === 'path') {
      const flow = graph.services.find((s) => s.id === selection.service)?.flows.find((f) => f.id === selection.flow)
      return flow ? projectPath(graph, selection.service, flow) : null
    }
    return around(visible.edges, selection.node)
  }, [selection, graph, visible, impact, simulation, setup])

  const toggleExpanded = useCallback(
    (id: string) => {
      const current = viewRef.current.expanded ?? []
      changeView({ expanded: current.includes(id) ? current.filter((x) => x !== id) : [...current, id] })
    },
    [changeView],
  )

  const [nodes, setNodes] = useState<ProjectNode[]>([])
  useEffect(() => {
    if (!arranged) return
    setNodes(
      visible.nodes.flatMap((n) => {
        const position = saved?.[n.id] ?? arranged[n.id]
        // The layout for what was just ticked is still being worked out.
        if (!position) return []
        const open = n.kind === 'service' && expanded.has(n.service.id)
        return [{ id: n.id, type: 'project' as const, position, ...nodeSize(n, open), ...(open ? { zIndex: 5 } : {}), data: { view: n, color: colors.get(n.id) ?? NEUTRAL, expanded: open, onToggle: toggleExpanded } }]
      }),
    )
  }, [arranged, saved, visible, expanded, toggleExpanded, colors])

  // Fit when the set of boxes changes, not when one is moved or opened.
  const shownIds = nodes.map((n) => n.id).join('|')
  useEffect(() => {
    if (!shownIds) return
    const frame = requestAnimationFrame(() => void fitView({ padding: 0.05, maxZoom: 1.1, duration: 200 }))
    return () => cancelAnimationFrame(frame)
  }, [shownIds, fitView])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelection(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const shownNodes = useMemo(() => {
    const badgeOf = (n: ProjectNode): ProjectNode['data']['badge'] => {
      const { view: box } = n.data
      if (!simulation) return undefined
      if (box.kind === 'topic') return simulation.topics.has(box.topic.name) ? { text: `${perSecond(simulation.topics.get(box.topic.name)!)}/s`, color: 'var(--color-muted)' } : undefined
      if (box.kind === 'outside') return undefined
      const { status, busiest } = simulation.services.get(box.service.id)!
      if (status === 'idle') return undefined
      return status === 'down' ? { text: 'DOWN', color: SERVICE_STATUS.down.color, down: true } : { text: busiest?.utilization == null ? SERVICE_STATUS[status].label : `${Math.round(busiest.utilization * 100)}%`, color: SERVICE_STATUS[status].color }
    }
    if (!highlighted && !simulation) return nodes
    return nodes.map((n) => ({ ...n, data: { ...n.data, badge: badgeOf(n), ...(highlighted ? { path: highlighted.nodes.has(n.id) ? ('on' as const) : ('off' as const) } : {}) } }))
  }, [nodes, highlighted, simulation])
  const shownEdges = useMemo(() => {
    const boxes = new Map(nodes.map((n) => [n.id, n]))
    return visible.edges.map((e): Edge => {
      const [from, to] = [boxes.get(e.from), boxes.get(e.to)]
      const on = highlighted?.edges.has(e.id)
      // The colour of the sender.
      const color = colors.get(e.from) ?? NEUTRAL
      return {
        id: e.id,
        source: e.from,
        target: e.to,
        ...(from && to ? facingSides(from, to) : {}),
        className: on === undefined ? undefined : on ? 'on-path' : 'off-path',
        animated: on ?? false,
        markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16, color },
        style: { stroke: color, strokeWidth: on ? 2.6 : 1.5, ...(e.kind === 'event' ? { strokeDasharray: '6 4' } : {}), opacity: on === false ? 0.1 : on ? 1 : 0.75 },
        ...(e.labels.length > 0 && on !== false
          ? { label: e.labels.length > 1 ? `${e.labels[0]} +${e.labels.length - 1}` : e.labels[0], labelStyle: { fill: 'var(--color-foreground)', fontSize: 10.5, fontFamily: 'var(--font-mono)' }, labelBgStyle: { fill: 'var(--color-canvas)' }, labelBgPadding: [5, 3] as [number, number] }
          : {}),
      }
    })
  }, [visible, highlighted, nodes, colors])

  if (status !== 'ready') {
    return (
      <Page name="" onBack={onBack}>
        <div role="status" style={{ margin: 'auto', fontSize: 13, color: 'var(--color-subtle)' }}>
          {status === 'loading' ? 'Loading project…' : status === 'missing' ? 'Project not found. It may have been deleted, or belong to an account that is not signed in here.' : 'This project could not be shown.'}
        </div>
      </Page>
    )
  }

  const select = (next: ProjectSelection | null) => setSelection(next)
  const zoomOf = (id: string): (() => void) | undefined => {
    const service = architectures.find((a) => a.id === id)
    const component = service && entryComponent(service)
    return component ? () => onCode({ view: 'code', architecture: id, component }) : undefined
  }
  const commands = (): Command[] => [
    ...(code ? [{ id: 'diagram', group: 'Do', label: 'Back to the diagram', run: () => onCode(null) }] : []),
    ...(code ? [] : [{ id: 'simulate', group: 'Do', label: simulating ? 'Stop simulating' : 'Simulate all services', keywords: 'load test traffic down', run: toggleSimulation }]),
    { id: 'projects', group: 'Do', label: 'All projects', keywords: 'dashboard home back', run: onBack },
    ...(code
      ? []
      : graph.services
          .filter((s) => !hidden.has(s.id))
          .map((s) => ({
            id: `go:${s.id}`,
            group: 'Go to',
            label: s.name,
            hint: 'Service',
            run: () => {
              select({ kind: 'node', node: serviceNode(s.id) })
              void fitView({ nodes: [{ id: serviceNode(s.id) }], padding: 1.5, maxZoom: 1.1, duration: 300 })
            },
          }))),
  ]
  return (
    <SourceLinksProvider architecture={code?.architecture ?? ''} nameOf={(id) => architectures.find((a) => a.id === id)?.name ?? 'this service'}>
    <div inert={code !== undefined} style={{ display: 'contents' }}>
    <Page
      name={name}
      onBack={onBack}
      note={saveFailed ? 'Your arrangement could not be saved' : undefined}
      actions={
        <>
        <CommandButton />
        <button type="button" aria-pressed={simulating} onClick={toggleSimulation} title="Send traffic through all services together" style={{ ...barButton, ...(simulating ? { background: 'var(--color-accent-muted)', color: 'var(--color-accent)' } : {}) }}>
          <Activity size={14} /> Simulate
        </button>
        <button type="button" onClick={() => changeView({ [positionsKey]: undefined })} disabled={!saved} title={saved ? 'Undo your moves and arrange the boxes again' : 'The boxes are arranged automatically'} style={{ ...barButton, opacity: saved ? 1 : 0.5, cursor: saved ? 'pointer' : 'default' }}>
          <Network size={14} /> Arrange
        </button>
        </>
      }
    >
      <ServicesPanel
        graph={graph}
        colors={colors}
        hidden={hidden}
        neighbours={view.neighbours ?? false}
        onHiddenChange={(ids) => changeView({ hidden: ids, selectionPositions: undefined })}
        onNeighboursChange={(neighbours) => changeView({ neighbours, selectionPositions: undefined })}
        onSelectService={(id) => select({ kind: 'node', node: serviceNode(id) })}
        onLink={(key, service) => changeView({ links: { ...view.links, [key]: service } })}
        onUnlink={(key) => changeView({ links: Object.fromEntries(Object.entries(view.links ?? {}).filter(([k]) => k !== key)) })}
      />
      <div data-stage="diagram" style={{ position: 'relative', flex: 1, minWidth: 0, background: 'var(--color-canvas)' }}>
        <ReactFlow
          colorMode="dark"
          nodes={shownNodes}
          edges={shownEdges}
          nodeTypes={nodeTypes}
          onNodesChange={(changes: NodeChange<ProjectNode>[]) => setNodes((ns) => applyNodeChanges(changes.filter((c) => c.type !== 'remove' && c.type !== 'select'), ns))}
          onNodeDragStop={(_, moved) => changeView({ [positionsKey]: { ...saved, ...Object.fromEntries(nodes.map((n) => [n.id, n.position])), [moved.id]: moved.position } })}
          onNodeClick={(_, node) => select({ kind: 'node', node: node.id })}
          onNodeDoubleClick={(_, node) => {
            const { view: box } = node.data
            if (box.kind === 'service') zoomOf(box.service.id)?.()
          }}
          zoomOnDoubleClick={false}
          onPaneClick={() => select(null)}
          nodesConnectable={false}
          edgesFocusable={false}
          elementsSelectable
          deleteKeyCode={null}
          minZoom={0.15}
          proOptions={{ hideAttribution: true }}
        >
          <Background variant={BackgroundVariant.Dots} gap={22} size={1} color="var(--color-line)" />
          <Controls showInteractive={false} />
          <MiniMap pannable zoomable style={{ width: 130, height: 90 }} nodeColor={(n) => (n as ProjectNode).data.color} maskColor="rgba(11,12,14,.7)" />
        </ReactFlow>
        {visible.nodes.length === 0 && (
          <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', pointerEvents: 'none', fontSize: 13, color: 'var(--color-subtle)' }}>
            {graph.services.length === 0 ? 'This project has no architectures yet.' : 'Tick a service on the left to show it.'}
          </div>
        )}
      </div>
      <DetailsPanel
        simulation={simulation && setup && <ProjectSimPanel inputs={architectures} graph={graph} setup={setup} result={simulation} onChange={setSetup} onSelectService={(id) => select({ kind: 'node', node: serviceNode(id) })} />}
        graph={graph}
        colors={colors}
        hidden={hidden}
        impact={impact}
        selection={selection}
        onSelect={select}
        onSelectTopic={(topic) => select({ kind: 'node', node: topicNode(topic) })}
        onOpenArchitecture={onOpenArchitecture}
        zoomOf={zoomOf}
        onSequence={(architecture, flow) => onCode({ view: 'sequence', architecture, flow: flow.id })}
      />
    </Page>
    </div>
    {code && <CodeView at={code} sources={architectures} graph={graph} root={name} onGo={onCode} onImpact={(target) => { select({ kind: 'impact', target }); onCode(null) }} />}
    <CommandPalette commands={commands} more={() => openCommands(repo, { openArchitecture: onOpenArchitecture, openProject: onOpenProject }, projectId)} />
    </SourceLinksProvider>
  )
}

function Page({ name, note, actions, onBack, children }: { name: string; note?: string; actions?: React.ReactNode; onBack: () => void; children: React.ReactNode }) {
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', background: 'var(--color-background)', color: 'var(--color-foreground)', fontFamily: 'var(--font-sans)' }}>
      <header style={{ display: 'flex', alignItems: 'center', gap: 10, height: 52, flexShrink: 0, padding: '0 14px', borderBottom: '1px solid var(--color-line)' }}>
        <button type="button" onClick={onBack} title="Back to all projects" style={barButton}>
          <ChevronLeft size={15} /> Projects
        </button>
        <Workflow size={16} color="var(--color-accent)" />
        <h1 style={{ margin: 0, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 14, fontWeight: 600 }}>{name}</h1>
        <div style={{ flex: 1 }} />
        {note && <span role="alert" style={{ fontSize: 12, color: '#f87171' }}>{note}</span>}
        {actions}
      </header>
      <div style={{ display: 'flex', flex: 1, minHeight: 0 }}>{children}</div>
    </div>
  )
}

const barButton: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 5,
  padding: '6px 11px',
  borderRadius: 8,
  border: '1px solid var(--color-line)',
  background: 'var(--color-surface)',
  color: 'var(--color-muted)',
  fontFamily: 'var(--font-sans)',
  fontSize: 12.5,
  cursor: 'pointer',
}
