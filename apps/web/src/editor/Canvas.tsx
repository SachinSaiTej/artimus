/**
 * The React Flow canvas. Kept deliberately thin: it renders the graph view and
 * translates a palette drop into a flow-space position, delegating the actual
 * model mutation to the parent (which owns the AAL document). Node creation,
 * connection, and deletion semantics are added in later M3 slices.
 */
import { useCallback } from 'react'
import {
  ReactFlow,
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  useReactFlow,
  type Edge,
  type OnNodesChange,
  type OnEdgesChange,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { ComponentNode } from './ComponentNode'
import { EDITOR_DND_MIME } from './presentation'
import type { ComponentNode as ComponentNodeType } from './aal-mapping'

const nodeTypes = { component: ComponentNode }

export function Canvas({
  nodes,
  edges,
  onNodesChange,
  onEdgesChange,
  onAddComponent,
}: {
  nodes: ComponentNodeType[]
  edges: Edge[]
  onNodesChange: OnNodesChange<ComponentNodeType>
  onEdgesChange: OnEdgesChange
  onAddComponent: (type: string, position: { x: number; y: number }) => void
}) {
  const { screenToFlowPosition } = useReactFlow()

  const onDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault()
      const raw = event.dataTransfer.getData(EDITOR_DND_MIME)
      if (!raw) return
      let payload: { type?: string }
      try {
        payload = JSON.parse(raw)
      } catch {
        return
      }
      if (!payload.type) return
      const position = screenToFlowPosition({ x: event.clientX, y: event.clientY })
      onAddComponent(payload.type, position)
    },
    [screenToFlowPosition, onAddComponent],
  )

  return (
    <div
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
        nodeTypes={nodeTypes}
        colorMode="dark"
        deleteKeyCode={null}
        fitView
        fitViewOptions={{ padding: 0.3, maxZoom: 1 }}
        proOptions={{ hideAttribution: true }}
      >
        <Background variant={BackgroundVariant.Dots} gap={18} size={1} />
        <Controls showInteractive={false} />
        <MiniMap pannable zoomable style={{ background: 'var(--color-surface)' }} />
      </ReactFlow>
    </div>
  )
}
