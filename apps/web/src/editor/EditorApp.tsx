/**
 * Editor shell + state owner for one architecture. Holds the canonical AAL
 * document in a ref (source of truth), mirrors it into the React Flow view, and
 * persists through the ArtimusRepository seam. M3 slice 2 scope: load a given
 * architecture, drag-to-add components, create/delete connections, delete
 * components, save. Properties inspector + validation (slice 3) and undo/redo
 * (slice 4) build on this.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  addEdge,
  MarkerType,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  type Connection,
  type Edge,
} from '@xyflow/react'
import type { AalConnection, AalDocument } from '@artimus/aal-spec'
import { newId } from '../persistence/ids'
import type { Architecture, ArtimusRepository } from '../persistence/repository'
import { Canvas } from './Canvas'
import { Palette } from './Palette'
import { EditorTopBar, type SaveState } from './TopBar'
import {
  applyNodePositions,
  documentToGraph,
  makeComponent,
  type ComponentNode,
} from './aal-mapping'

export function EditorApp({
  repo,
  architectureId,
  onBack,
}: {
  repo: ArtimusRepository
  architectureId: string
  onBack: () => void
}) {
  /** Canonical document — everything the canvas can't see (config, groups, …) lives here. */
  const docRef = useRef<AalDocument | null>(null)

  const [nodes, setNodes, onNodesChange] = useNodesState<ComponentNode>([])
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([])
  const [archName, setArchName] = useState('Loading…')
  const [systemName, setSystemName] = useState('')
  const [saveState, setSaveState] = useState<SaveState>('idle')
  const [status, setStatus] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading')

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
        setSaveState('idle')
        setStatus('ready')
      })
      .catch((error: unknown) => {
        if (cancelled) return
        console.error('[editor] load failed', error)
        setStatus('error')
      })
    return () => {
      cancelled = true
    }
  }, [repo, architectureId, setNodes, setEdges])

  const markDirty = useCallback(() => {
    setSaveState((s) => (s === 'saving' ? s : 'dirty'))
  }, [])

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
      const component = makeComponent(
        type,
        position,
        newId('comp'),
        doc.components.map((c) => c.name),
      )
      docRef.current = { ...doc, components: [...doc.components, component] }
      setNodes((ns: ComponentNode[]) =>
        ns.concat(documentToGraph({ ...doc, components: [component], connections: [] }).nodes),
      )
      markDirty()
    },
    [setNodes, markDirty],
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
        addEdge({ ...connection, id: edgeId, markerEnd: { type: MarkerType.ArrowClosed } }, es),
      )
      markDirty()
    },
    [setEdges, markDirty],
  )

  // Keep the AAL document in sync with canvas deletions.
  const handleNodesDelete = useCallback((deleted: ComponentNode[]) => {
    const doc = docRef.current
    if (!doc) return
    const removed = new Set(deleted.map((n) => n.id))
    docRef.current = {
      ...doc,
      components: doc.components.filter((c) => !removed.has(c.id)),
      connections: doc.connections.filter((c) => !removed.has(c.from) && !removed.has(c.to)),
    }
  }, [])

  const handleEdgesDelete = useCallback((deleted: Edge[]) => {
    const doc = docRef.current
    if (!doc) return
    const removed = new Set(deleted.map((e) => e.id))
    docRef.current = { ...doc, connections: doc.connections.filter((c) => !removed.has(c.id)) }
  }, [])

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

  const body = useMemo(() => {
    if (status === 'loading') return <CenterNote>Loading architecture…</CenterNote>
    if (status === 'missing')
      return <CenterNote>Architecture not found. It may have been deleted.</CenterNote>
    if (status === 'error') return <CenterNote tone="error">Failed to load architecture.</CenterNote>
    return (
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
            onAddComponent={handleAddComponent}
          />
        </ReactFlowProvider>
      </div>
    )
  }, [
    status,
    nodes,
    edges,
    handleNodesChange,
    handleEdgesChange,
    handleConnect,
    handleNodesDelete,
    handleEdgesDelete,
    handleAddComponent,
  ])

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
        onSave={handleSave}
        onBack={onBack}
      />
      {body}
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
