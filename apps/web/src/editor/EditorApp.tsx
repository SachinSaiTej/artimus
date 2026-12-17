/**
 * Editor shell + state owner for one architecture. Holds the canonical AAL
 * document in a ref (source of truth), mirrors it into the React Flow view, runs
 * live validation, and persists through the ArtimusRepository seam. M3 slice 3
 * adds the properties inspector + validation feedback on top of slice 2's
 * canvas/connections/delete. Undo/redo + tests land in slice 4.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  addEdge,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  type Connection,
  type Edge,
} from '@xyflow/react'
import {
  validateAalDocument,
  type AalConnection,
  type AalDocument,
  type ConnectionType,
  type ValidationIssue,
} from '@artimus/aal-spec'
import { newId } from '../persistence/ids'
import type { Architecture, ArtimusRepository } from '../persistence/repository'
import { Canvas } from './Canvas'
import { Palette } from './Palette'
import { EditorTopBar, type SaveState } from './TopBar'
import {
  Inspector,
  type ComponentPatch,
  type ConnectionPatch,
  type InspectorSelection,
} from './Inspector'
import {
  applyNodePositions,
  documentToGraph,
  edgeVisualForType,
  makeComponent,
  type ComponentNode,
} from './aal-mapping'

type SelIds = { nodes: string[]; edges: string[] }

function mergeConfig(
  base: Record<string, unknown>,
  patch: Record<string, number | undefined>,
): Record<string, unknown> {
  const next = { ...base }
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) delete next[key]
    else next[key] = value
  }
  return next
}

export function EditorApp({
  repo,
  architectureId,
  onBack,
}: {
  repo: ArtimusRepository
  architectureId: string
  onBack: () => void
}) {
  const docRef = useRef<AalDocument | null>(null)

  const [nodes, setNodes, onNodesChange] = useNodesState<ComponentNode>([])
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([])
  const [archName, setArchName] = useState('Loading…')
  const [systemName, setSystemName] = useState('')
  const [saveState, setSaveState] = useState<SaveState>('idle')
  const [status, setStatus] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading')
  const [selIds, setSelIds] = useState<SelIds>({ nodes: [], edges: [] })
  // Bumped on every mutation of docRef so validation + derived views recompute.
  const [docVersion, setDocVersion] = useState(0)
  const bumpDoc = useCallback(() => setDocVersion((v) => v + 1), [])

  // Load the requested architecture whenever the id changes.
  useEffect(() => {
    let cancelled = false
    setStatus('loading')
    repo
      .getArchitecture(architectureId)
      .then((arch: Architecture | null) => {
        if (cancelled) return
        if (!arch) {
          setStatus('missing')
          return
        }
        docRef.current = arch.aal
        const graph = documentToGraph(arch.aal)
        setNodes(graph.nodes)
        setEdges(graph.edges)
        setArchName(arch.name)
        setSystemName(arch.aal.system.name)
        setSelIds({ nodes: [], edges: [] })
        setSaveState('idle')
        setStatus('ready')
        bumpDoc()
      })
      .catch((error: unknown) => {
        if (cancelled) return
        console.error('[editor] load failed', error)
        setStatus('error')
      })
    return () => {
      cancelled = true
    }
  }, [repo, architectureId, setNodes, setEdges, bumpDoc])

  const markDirty = useCallback(() => {
    setSaveState((s) => (s === 'saving' ? s : 'dirty'))
  }, [])

  // --- Live validation ---
  const issues = useMemo<ValidationIssue[]>(() => {
    const doc = docRef.current
    return doc ? validateAalDocument(doc) : []
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docVersion])

  // Reflect error state onto nodes (red ring) without touching positions.
  useEffect(() => {
    const invalid = new Set<string>()
    for (const issue of issues) {
      if (issue.severity === 'error') for (const id of issue.entityIds) invalid.add(id)
    }
    setNodes((ns: ComponentNode[]) =>
      ns.map((n) => {
        const inv = invalid.has(n.id)
        return n.data.invalid === inv ? n : { ...n, data: { ...n.data, invalid: inv } }
      }),
    )
  }, [issues, setNodes])

  // --- Canvas event handlers ---
  const handleNodesChange = useCallback<typeof onNodesChange>(
    (changes) => {
      onNodesChange(changes)
      if (changes.some((c) => c.type === 'position' || c.type === 'remove')) markDirty()
    },
    [onNodesChange, markDirty],
  )

  const handleEdgesChange = useCallback<typeof onEdgesChange>(
    (changes) => {
      onEdgesChange(changes)
      if (changes.some((c) => c.type === 'remove')) markDirty()
    },
    [onEdgesChange, markDirty],
  )

  const handleAddComponent = useCallback(
    (type: string, position: { x: number; y: number }) => {
      const doc = docRef.current
      if (!doc) return
      const component = makeComponent(type, position, newId('comp'), doc.components.map((c) => c.name))
      docRef.current = { ...doc, components: [...doc.components, component] }
      setNodes((ns: ComponentNode[]) =>
        ns.concat(documentToGraph({ ...doc, components: [component], connections: [] }).nodes),
      )
      bumpDoc()
      markDirty()
    },
    [setNodes, bumpDoc, markDirty],
  )

  const handleConnect = useCallback(
    (connection: Connection) => {
      const doc = docRef.current
      if (!doc || !connection.source || !connection.target) return
      const edgeId = newId('conn')
      const aalConnection: AalConnection = {
        id: edgeId,
        from: connection.source,
        to: connection.target,
        type: 'synchronous',
        config: {},
        metadata: {},
      }
      docRef.current = { ...doc, connections: [...doc.connections, aalConnection] }
      setEdges((es: Edge[]) =>
        addEdge({ ...connection, id: edgeId, ...edgeVisualForType('synchronous') }, es),
      )
      bumpDoc()
      markDirty()
    },
    [setEdges, bumpDoc, markDirty],
  )

  const handleNodesDelete = useCallback(
    (deleted: ComponentNode[]) => {
      const doc = docRef.current
      if (!doc) return
      const removed = new Set(deleted.map((n) => n.id))
      docRef.current = {
        ...doc,
        components: doc.components.filter((c) => !removed.has(c.id)),
        connections: doc.connections.filter((c) => !removed.has(c.from) && !removed.has(c.to)),
      }
      bumpDoc()
      markDirty()
    },
    [bumpDoc, markDirty],
  )

  const handleEdgesDelete = useCallback(
    (deleted: Edge[]) => {
      const doc = docRef.current
      if (!doc) return
      const removed = new Set(deleted.map((e) => e.id))
      docRef.current = { ...doc, connections: doc.connections.filter((c) => !removed.has(c.id)) }
      bumpDoc()
      markDirty()
    },
    [bumpDoc, markDirty],
  )

  // --- Inspector edits ---
  const handleComponentChange = useCallback(
    (id: string, patch: ComponentPatch) => {
      const doc = docRef.current
      if (!doc) return
      docRef.current = {
        ...doc,
        components: doc.components.map((c) => {
          if (c.id !== id) return c
          const next = { ...c }
          if (patch.name !== undefined) next.name = patch.name
          if (patch.config) next.config = mergeConfig(c.config, patch.config)
          return next
        }),
      }
      if (patch.name !== undefined) {
        setNodes((ns: ComponentNode[]) =>
          ns.map((n) => (n.id === id ? { ...n, data: { ...n.data, name: patch.name! } } : n)),
        )
      }
      bumpDoc()
      markDirty()
    },
    [setNodes, bumpDoc, markDirty],
  )

  const handleConnectionChange = useCallback(
    (id: string, patch: ConnectionPatch) => {
      const doc = docRef.current
      if (!doc) return
      let newType: ConnectionType | undefined
      docRef.current = {
        ...doc,
        connections: doc.connections.map((c) => {
          if (c.id !== id) return c
          const next = { ...c }
          if (patch.type !== undefined) {
            next.type = patch.type
            newType = patch.type
          }
          if ('protocol' in patch) {
            if (patch.protocol) next.protocol = patch.protocol
            else delete next.protocol
          }
          if (patch.config) next.config = mergeConfig(c.config, patch.config)
          return next
        }),
      }
      if (newType) {
        setEdges((es: Edge[]) =>
          es.map((e) => (e.id === id ? { ...e, ...edgeVisualForType(newType!) } : e)),
        )
      }
      bumpDoc()
      markDirty()
    },
    [setEdges, bumpDoc, markDirty],
  )

  const focusEntity = useCallback(
    (id: string) => {
      const doc = docRef.current
      if (!doc) return
      const isComponent = doc.components.some((c) => c.id === id)
      setNodes((ns: ComponentNode[]) => ns.map((n) => ({ ...n, selected: isComponent && n.id === id })))
      setEdges((es: Edge[]) => es.map((e) => ({ ...e, selected: !isComponent && e.id === id })))
    },
    [setNodes, setEdges],
  )

  const handleSave = useCallback(async () => {
    const doc = docRef.current
    if (!doc) return
    setSaveState('saving')
    try {
      const merged = applyNodePositions(doc, nodes)
      const saved = await repo.saveArchitecture(architectureId, merged)
      docRef.current = saved.aal
      setSaveState('saved')
    } catch (error) {
      console.error('[editor] save failed', error)
      setSaveState('error')
    }
  }, [repo, architectureId, nodes])

  // --- Derived views for the inspector ---
  const selection = useMemo<InspectorSelection>(() => {
    const doc = docRef.current
    if (!doc) return null
    const nodeId = selIds.nodes[0]
    if (nodeId) {
      const component = doc.components.find((c) => c.id === nodeId)
      if (component) return { kind: 'component', component }
    }
    const edgeId = selIds.edges[0]
    if (edgeId) {
      const connection = doc.connections.find((c) => c.id === edgeId)
      if (connection) return { kind: 'connection', connection }
    }
    return null
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selIds, docVersion])

  const summary = useMemo(() => {
    const doc = docRef.current
    return {
      systemName,
      componentCount: doc?.components.length ?? 0,
      connectionCount: doc?.connections.length ?? 0,
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [systemName, docVersion])

  const componentName = useCallback(
    (id: string) => docRef.current?.components.find((c) => c.id === id)?.name ?? id,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [docVersion],
  )

  const errorCount = issues.filter((i) => i.severity === 'error').length
  const warningCount = issues.length - errorCount

  if (status !== 'ready') {
    return (
      <Frame
        archName={archName}
        systemName={systemName}
        saveState={saveState}
        errorCount={0}
        warningCount={0}
        onSave={handleSave}
        onBack={onBack}
      >
        <CenterNote tone={status === 'error' ? 'error' : undefined}>
          {status === 'loading' && 'Loading architecture…'}
          {status === 'missing' && 'Architecture not found. It may have been deleted.'}
          {status === 'error' && 'Failed to load architecture.'}
        </CenterNote>
      </Frame>
    )
  }

  return (
    <Frame
      archName={archName}
      systemName={systemName}
      saveState={saveState}
      errorCount={errorCount}
      warningCount={warningCount}
      onSave={handleSave}
      onBack={onBack}
    >
      <div style={{ display: 'flex', flex: 1, minHeight: 0 }}>
        <Palette />
        <ReactFlowProvider>
          <Canvas
            nodes={nodes}
            edges={edges}
            onNodesChange={handleNodesChange}
            onEdgesChange={handleEdgesChange}
            onConnect={handleConnect}
            onNodesDelete={handleNodesDelete}
            onEdgesDelete={handleEdgesDelete}
            onSelectionChange={setSelIds}
            onAddComponent={handleAddComponent}
          />
        </ReactFlowProvider>
        <Inspector
          selection={selection}
          summary={summary}
          issues={issues}
          componentName={componentName}
          onComponentChange={handleComponentChange}
          onConnectionChange={handleConnectionChange}
          onFocusEntity={focusEntity}
        />
      </div>
    </Frame>
  )
}

function Frame({
  archName,
  systemName,
  saveState,
  errorCount,
  warningCount,
  onSave,
  onBack,
  children,
}: {
  archName: string
  systemName: string
  saveState: SaveState
  errorCount: number
  warningCount: number
  onSave: () => void
  onBack: () => void
  children: React.ReactNode
}) {
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        flexDirection: 'column',
        background: 'var(--color-background)',
      }}
    >
      <EditorTopBar
        archName={archName}
        systemName={systemName}
        saveState={saveState}
        errorCount={errorCount}
        warningCount={warningCount}
        onSave={onSave}
        onBack={onBack}
      />
      {children}
    </div>
  )
}

function CenterNote({ children, tone }: { children: React.ReactNode; tone?: 'error' }) {
  return (
    <div
      style={{
        flex: 1,
        display: 'grid',
        placeItems: 'center',
        color: tone === 'error' ? '#f87171' : 'var(--color-muted)',
        fontSize: 14,
      }}
    >
      {children}
    </div>
  )
}
