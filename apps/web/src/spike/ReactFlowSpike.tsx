/** SPIKE-ONLY (editor-library evaluation). Delete with src/spike/. */
import { useCallback } from 'react'
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  Controls,
  addEdge,
  useNodesState,
  useEdgesState,
  useReactFlow,
  Handle,
  Position,
  MarkerType,
  type Node,
  type Edge,
  type Connection,
  type NodeProps,
  type OnSelectionChangeParams,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { SPIKE_DND_MIME, type SpikeComponent, type SpikeSelection } from './palette'

interface ArchData extends Record<string, unknown> {
  label: string
  accent: string
  type: string
}
type ArchNodeType = Node<ArchData, 'arch'>

const handleStyle = { width: 8, height: 8, background: '#64748b', border: 'none' }

function ArchNode({ data, selected }: NodeProps<ArchNodeType>) {
  return (
    <div
      style={{
        minWidth: 170,
        padding: '10px 14px',
        borderRadius: 8,
        borderLeft: `3px solid ${data.accent}`,
        background: '#161a22',
        color: '#e5e7eb',
        fontSize: 13,
        fontWeight: 500,
        boxShadow: selected ? `0 0 0 2px ${data.accent}` : '0 1px 2px rgba(0,0,0,.4)',
      }}
    >
      <Handle type="target" position={Position.Left} style={handleStyle} />
      {data.label}
      <Handle type="source" position={Position.Right} style={handleStyle} />
    </div>
  )
}

const nodeTypes = { arch: ArchNode }

let counter = 0
const nextId = () => `n${++counter}`

function Flow({ onSelect }: { onSelect: (s: SpikeSelection | null) => void }) {
  const [nodes, setNodes, onNodesChange] = useNodesState<ArchNodeType>([])
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([])
  const { screenToFlowPosition } = useReactFlow()

  const onConnect = useCallback(
    (c: Connection) =>
      setEdges((es: Edge[]) => addEdge({ ...c, markerEnd: { type: MarkerType.ArrowClosed } }, es)),
    [setEdges],
  )

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault()
      const raw = e.dataTransfer.getData(SPIKE_DND_MIME)
      if (!raw) return
      const item = JSON.parse(raw) as SpikeComponent
      const position = screenToFlowPosition({ x: e.clientX, y: e.clientY })
      setNodes((ns: ArchNodeType[]) =>
        ns.concat({
          id: nextId(),
          type: 'arch',
          position,
          data: { label: item.label, accent: item.accent, type: item.type },
        }),
      )
    },
    [screenToFlowPosition, setNodes],
  )

  const onSelectionChange = useCallback(
    ({ nodes: selected }: OnSelectionChangeParams) => {
      const n = selected[0] as ArchNodeType | undefined
      onSelect(n ? { id: n.id, label: n.data.label, type: n.data.type, engine: 'React Flow' } : null)
    },
    [onSelect],
  )

  return (
    <div
      style={{ position: 'absolute', inset: 0 }}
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
        onSelectionChange={onSelectionChange}
        nodeTypes={nodeTypes}
        colorMode="dark"
        fitView
        proOptions={{ hideAttribution: true }}
      >
        <Background />
        <Controls />
      </ReactFlow>
    </div>
  )
}

export function ReactFlowSpike({ onSelect }: { onSelect: (s: SpikeSelection | null) => void }) {
  return (
    <ReactFlowProvider>
      <Flow onSelect={onSelect} />
    </ReactFlowProvider>
  )
}
