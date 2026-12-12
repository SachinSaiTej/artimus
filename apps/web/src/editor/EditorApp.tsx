/**
 * Editor shell + state owner. Holds the canonical AAL document in a ref (the
 * source of truth), mirrors it into the React Flow view, and persists through
 * the ArtimusRepository seam. Slice 1 scope: shell, palette, canvas, drag-to-add,
 * and load/save of a real AAL document. Connections, inspector, delete, and
 * undo/redo land in later M3 slices.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  type Edge,
} from '@xyflow/react'
import type { AalDocument } from '@artimus/aal-spec'
import { newId } from '../persistence/ids'
import type { Architecture, ArtimusRepository } from '../persistence/repository'
import { Canvas } from './Canvas'
import { Palette } from './Palette'
import { TopBar, type SaveState } from './TopBar'
import {
  applyNodePositions,
  documentToGraph,
  makeComponent,
  type ComponentNode,
} from './aal-mapping'
import { createRepository, openWorkspace, rememberArchitectureId } from './workspace'

export function EditorApp() {
  const repoRef = useRef<ArtimusRepository | null>(null)
  if (!repoRef.current) repoRef.current = createRepository()
  const repo = repoRef.current

  /** Canonical document — everything the canvas can't see (config, groups, …) lives here. */
  const docRef = useRef<AalDocument | null>(null)
  const archIdRef = useRef<string | null>(null)

  const [nodes, setNodes, onNodesChange] = useNodesState<ComponentNode>([])
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([])
  const [systemName, setSystemName] = useState('Loading…')
  const [saveState, setSaveState] = useState<SaveState>('idle')
  const [loadError, setLoadError] = useState<string | null>(null)

  // Load (or bootstrap) the architecture once.
  useEffect(() => {
    let cancelled = false
    openWorkspace(repo)
      .then((arch: Architecture) => {
        if (cancelled) return
        hydrate(arch)
      })
      .catch((error: unknown) => {
        if (cancelled) return
        setLoadError(error instanceof Error ? error.message : String(error))
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function hydrate(arch: Architecture) {
    docRef.current = arch.aal
    archIdRef.current = arch.id
    rememberArchitectureId(arch.id)
    const graph = documentToGraph(arch.aal)
    setNodes(graph.nodes)
    setEdges(graph.edges)
    setSystemName(arch.aal.system.name || arch.name)
    setSaveState('idle')
  }

  const markDirty = useCallback(() => {
    setSaveState((s) => (s === 'saving' ? s : 'dirty'))
  }, [])

  // Wrap change handlers to flag unsaved edits on real position moves / additions.
  const handleNodesChange = useCallback<typeof onNodesChange>(
    (changes) => {
      onNodesChange(changes)
      if (changes.some((c) => c.type === 'position' || c.type === 'add' || c.type === 'remove')) {
        markDirty()
      }
    },
    [onNodesChange, markDirty],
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
        ns.concat(documentToGraph({ ...doc, components: [component] }).nodes),
      )
      markDirty()
    },
    [setNodes, markDirty],
  )

  const handleSave = useCallback(async () => {
    const doc = docRef.current
    const id = archIdRef.current
    if (!doc || !id) return
    setSaveState('saving')
    try {
      const merged = applyNodePositions(doc, nodes)
      const saved = await repo.saveArchitecture(id, merged)
      docRef.current = saved.aal
      setSaveState('saved')
    } catch (error) {
      console.error('[editor] save failed', error)
      setSaveState('error')
    }
  }, [repo, nodes])

  const content = useMemo(() => {
    if (loadError) {
      return (
        <div style={{ padding: 24, color: '#f87171', fontFamily: 'var(--font-mono)' }}>
          Failed to load workspace: {loadError}
        </div>
      )
    }
    return (
      <div style={{ display: 'flex', flex: 1, minHeight: 0 }}>
        <Palette />
        <ReactFlowProvider>
          <Canvas
            nodes={nodes}
            edges={edges}
            onNodesChange={handleNodesChange}
            onEdgesChange={onEdgesChange}
            onAddComponent={handleAddComponent}
          />
        </ReactFlowProvider>
      </div>
    )
  }, [loadError, nodes, edges, handleNodesChange, onEdgesChange, handleAddComponent])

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
      <TopBar systemName={systemName} saveState={saveState} onSave={handleSave} />
      {content}
    </div>
  )
}
