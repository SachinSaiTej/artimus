/**
 * The React Flow canvas. Renders the graph view and translates a palette drop
 * into a flow-space position; the parent owns the AAL document and performs the
 * model mutations. Node move/create/connect/delete are handled here as view
 * events and reflected into the AAL doc by the parent's callbacks.
 */
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react'
import {
  ReactFlow,
  Background,
  BackgroundVariant,
  Controls,
  MarkerType,
  MiniMap,
  useReactFlow,
  type Edge,
  type OnConnect,
  type OnNodesChange,
  type OnEdgesChange,
  type OnSelectionChangeParams,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { Trash2, Copy, Network, Waypoints } from 'lucide-react'
import { ComponentNode } from './ComponentNode'
import { PLACE_COLOR, PlaceNode } from './PlaceNode'
import { EDITOR_DND_MIME } from './presentation'
import type { ComponentNode as ComponentNodeType } from './aal-mapping'

const nodeTypes = { component: ComponentNode, place: PlaceNode }

const miniColor = (n: ComponentNodeType) => (n.data.place ? `color-mix(in srgb, ${PLACE_COLOR[n.data.place.kind]} 16%, transparent)` : '#4b5563')

const toolbarButtonStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 7,
  padding: '8px 14px',
  borderRadius: 9,
  border: '1px solid var(--color-line)',
  background: 'var(--color-surface)',
  fontSize: 12.5,
  fontWeight: 600,
  fontFamily: 'var(--font-sans)',
  boxShadow: '0 6px 18px rgba(0,0,0,.45)',
  cursor: 'pointer',
}

const defaultEdgeOptions = {
  markerEnd: { type: MarkerType.ArrowClosed, width: 18, height: 18 },
  style: { stroke: 'var(--color-line-strong)', strokeWidth: 1.5 },
}

/** What the command palette needs from the canvas. */
export interface CanvasHandle {
  /** The middle of what is on screen, in diagram coordinates. */
  center: () => { x: number; y: number }
  show: (id: string) => void
  autoLayout: () => void
}

export function Canvas({
  handle,
  nodes,
  edges,
  onNodesChange,
  onEdgesChange,
  onConnect,
  onBeforeDelete,
  onSelectionChange: onSelectionChangeProp,
  onNodeDragStart,
  onNodeDragStop,
  onAddComponent,
  onDuplicateNodes,
  onAutoLayout,
  onPaneClick,
  focusIds,
  neighbours,
  readOnly = false,
}: {
  handle?: Ref<CanvasHandle>
  nodes: ComponentNodeType[]
  edges: Edge[]
  onNodesChange: OnNodesChange<ComponentNodeType>
  onEdgesChange: OnEdgesChange
  onConnect: OnConnect
  /** Applies the deletion as a validated command; resolves false to veto it. */
  onBeforeDelete: (params: { nodes: ComponentNodeType[]; edges: Edge[] }) => Promise<boolean>
  onSelectionChange: (selection: { nodes: string[]; edges: string[] }) => void
  onNodeDragStart: (dragged: string[]) => void
  onNodeDragStop: () => void
  onAddComponent: (type: string, position: { x: number; y: number }, product?: string) => void
  onDuplicateNodes: (ids: string[]) => void
  /** Re-arrange every component; resolves true when positions changed. */
  onAutoLayout?: () => Promise<boolean>
  onPaneClick?: () => void
  /** Bring these components into view whenever the set changes. */
  focusIds?: ReadonlySet<string>
  /** Set when the project has other services around this one. `key` changes with what is shown. */
  neighbours?: { shown: boolean; key: string; onToggle: () => void }
  /** Look, select, and zoom only. */
  readOnly?: boolean
}) {
  const { screenToFlowPosition, deleteElements, fitView } = useReactFlow()
  useEffect(() => {
    if (focusIds?.size) void fitView({ nodes: [...focusIds].map((id) => ({ id })), padding: 0.2, maxZoom: 1, duration: 300 })
  }, [focusIds, fitView])
  const neighbourKey = neighbours?.key
  useEffect(() => {
    if (neighbourKey === undefined) return
    const frame = requestAnimationFrame(() => void fitView({ padding: 0.15, maxZoom: 1 }))
    return () => cancelAnimationFrame(frame)
  }, [neighbourKey, fitView])
  const [layingOut, setLayingOut] = useState(false)
  const autoLayout = useCallback(async () => {
    if (!onAutoLayout) return
    setLayingOut(true)
    try {
      if (await onAutoLayout()) requestAnimationFrame(() => void fitView({ padding: 0.3, maxZoom: 1, duration: 300 }))
    } finally {
      setLayingOut(false)
    }
  }, [onAutoLayout, fitView])
  const stageRef = useRef<HTMLDivElement>(null)
  useImperativeHandle(
    handle,
    () => ({
      center: () => {
        const box = stageRef.current?.getBoundingClientRect() ?? new DOMRect()
        return screenToFlowPosition({ x: box.x + box.width / 2, y: box.y + box.height / 2 })
      },
      show: (id) => void fitView({ nodes: [{ id }], padding: 1, maxZoom: 1.1, duration: 300 }),
      autoLayout: () => void autoLayout(),
    }),
    [screenToFlowPosition, fitView, autoLayout],
  )
  const [selection, setSelection] = useState<{ nodes: string[]; edges: string[] }>({
    nodes: [],
    edges: [],
  })
  const duplicable = selection.nodes.filter((id) => !nodes.find((n) => n.id === id)?.data.place)
  const selectedCount = selection.nodes.length + selection.edges.length

  const onSelectionChange = useCallback(
    (params: OnSelectionChangeParams) => {
      const next = {
        nodes: params.nodes.map((n) => n.id),
        edges: params.edges.map((e) => e.id),
      }
      setSelection(next)
      onSelectionChangeProp(next)
    },
    [onSelectionChangeProp],
  )

  const deleteSelected = useCallback(() => {
    void deleteElements({
      nodes: selection.nodes.map((id) => ({ id })),
      edges: selection.edges.map((id) => ({ id })),
    })
  }, [deleteElements, selection])

  const onDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault()
      const raw = event.dataTransfer.getData(EDITOR_DND_MIME)
      if (!raw) return
      let payload: { type?: string; product?: string }
      try {
        payload = JSON.parse(raw)
      } catch {
        return
      }
      if (!payload.type) return
      const position = screenToFlowPosition({ x: event.clientX, y: event.clientY })
      onAddComponent(payload.type, position, payload.product)
    },
    [screenToFlowPosition, onAddComponent],
  )

  return (
    <div
      ref={stageRef}
      data-stage="diagram"
      style={{ position: 'relative', flex: 1, minWidth: 0, background: 'var(--color-canvas)' }}
      onDrop={onDrop}
      onDragOver={(e) => {
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
      }}
    >
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onBeforeDelete={onBeforeDelete}
        onSelectionChange={onSelectionChange}
        onNodeDragStart={(_, __, dragged) => onNodeDragStart(dragged.map((n) => n.id))}
        onNodeDragStop={onNodeDragStop}
        onSelectionDragStart={(_, dragged) => onNodeDragStart(dragged.map((n) => n.id))}
        onSelectionDragStop={onNodeDragStop}
        elevateNodesOnSelect={false}
        onPaneClick={onPaneClick}
        onNodeDoubleClick={(_, node) => node.data.zoom?.()}
        nodeTypes={nodeTypes}
        defaultEdgeOptions={defaultEdgeOptions}
        colorMode="dark"
        deleteKeyCode={readOnly ? null : ['Backspace', 'Delete']}
        nodesDraggable={!readOnly}
        nodesConnectable={!readOnly}
        minZoom={0.15}
        fitView
        fitViewOptions={{ padding: 0.3, maxZoom: 1 }}
        proOptions={{ hideAttribution: true }}
      >
        <Background variant={BackgroundVariant.Dots} gap={18} size={1} />
        <Controls showInteractive={false} />
        <MiniMap pannable zoomable nodeColor={miniColor} style={{ background: 'var(--color-surface)' }} />
      </ReactFlow>

      {neighbours && (
        <button
          type="button"
          aria-pressed={neighbours.shown}
          onClick={neighbours.onToggle}
          title="Names of the other services in this project that talk to this one. They are not part of this design."
          style={{ ...toolbarButtonStyle, position: 'absolute', top: 14, left: 14, zIndex: 5, color: neighbours.shown ? 'var(--color-accent)' : 'var(--color-muted)' }}
        >
          <Waypoints size={15} />
          Neighbours
        </button>
      )}

      {!readOnly && onAutoLayout && nodes.length > 1 && (
        <button
          type="button"
          onClick={() => void autoLayout()}
          disabled={layingOut}
          title="Arrange components left to right along their connections (undoable)"
          style={{
            ...toolbarButtonStyle,
            position: 'absolute',
            top: 14,
            right: 14,
            zIndex: 5,
            color: 'var(--color-foreground)',
            opacity: layingOut ? 0.6 : 1,
          }}
        >
          <Network size={15} />
          {layingOut ? 'Arranging…' : 'Auto-layout'}
        </button>
      )}

      {!readOnly && selectedCount > 0 && (
        <div
          style={{
            position: 'absolute',
            top: 14,
            left: '50%',
            transform: 'translateX(-50%)',
            display: 'flex',
            gap: 8,
            zIndex: 5,
          }}
        >
          {duplicable.length > 0 && (
            <button
              type="button"
              onClick={() => onDuplicateNodes(duplicable)}
              title="Duplicate selected components (⌘D)"
              style={{ ...toolbarButtonStyle, color: 'var(--color-foreground)' }}
            >
              <Copy size={15} />
              Duplicate {duplicable.length}
            </button>
          )}
          <button
            type="button"
            onClick={deleteSelected}
            title="Delete selection (or press Delete)"
            style={{ ...toolbarButtonStyle, color: '#f87171' }}
          >
            <Trash2 size={15} />
            Delete {selectedCount} selected
          </button>
        </div>
      )}
    </div>
  )
}
