/** Draws one code level. View-only: click to select, double-click to go in, the wheel only changes the size. */
import { useEffect, useMemo, useRef, useState } from 'react'
import { applyNodeChanges, Background, BackgroundVariant, Controls, MarkerType, ReactFlow, ReactFlowProvider, useReactFlow, type Edge, type NodeChange, type Viewport } from '@xyflow/react'
import { facingSides } from '../project/visible-graph'
import type { CodeEdge, CodeNode, CodePicture } from './code-graph'
import { CodeNodeView, ROLE_COLOR, type CodeFlowNode } from './CodeNodes'

const nodeTypes = { code: CodeNodeView }

export interface CodeCanvasProps {
  picture: CodePicture
  /** Highlighted box, and in the class view the highlighted method. */
  selected?: string
  method?: string
  /** Remembered place of this level. */
  viewport?: Viewport
  onViewport: (viewport: Viewport) => void
  systemOf: (component: string) => { name: string; type: string }
  onSelect: (node: CodeNode | null) => void
  /** What going into a box does; undefined when there is nothing inside. */
  zoomOf: (node: CodeNode) => (() => void) | undefined
  onMethod: (method: string) => void
}

export function CodeCanvas(props: CodeCanvasProps) {
  return (
    <ReactFlowProvider>
      <Canvas {...props} />
    </ReactFlowProvider>
  )
}

function Canvas({ picture, selected, method, viewport, onViewport, systemOf, onSelect, zoomOf, onMethod }: CodeCanvasProps) {
  const { fitView } = useReactFlow()
  const lit = useMemo(() => {
    if (method) {
      const edges = picture.edges.filter((e) => e.fromMethod === method || e.toMethod === method)
      return { edges: new Set(edges.map((e) => e.id)), nodes: new Set([...picture.nodes.filter((n) => n.kind === 'focus').map((n) => n.id), ...edges.flatMap((e) => [e.from, e.to])]) }
    }
    if (!selected) return null
    const edges = picture.edges.filter((e) => e.from === selected || e.to === selected)
    return { edges: new Set(edges.map((e) => e.id)), nodes: new Set([selected, ...edges.flatMap((e) => [e.from, e.to])]) }
  }, [picture, selected, method])

  const wanted = useMemo(
    () =>
      picture.nodes.map((view): CodeFlowNode => ({
        id: view.id,
        type: 'code',
        position: { x: view.x, y: view.y },
        width: view.width,
        height: view.height,
        draggable: false,
        connectable: false,
        deletable: false,
        selectable: view.kind !== 'title' && view.kind !== 'focus',
        focusable: view.kind !== 'title' && view.kind !== 'focus',
        selected: view.id === selected,
        // React Flow lets the pointer through boxes that cannot be selected; the methods inside are buttons.
        ...(view.kind === 'focus' ? { style: { pointerEvents: 'all' as const } } : {}),
        data: {
          view,
          onMethod,
          ...(view.kind === 'system' ? { system: systemOf(view.component) } : {}),
          ...(view.kind === 'focus' && method ? { method } : {}),
          ...(lit && view.kind !== 'title' ? { path: lit.nodes.has(view.id) ? ('on' as const) : ('off' as const) } : {}),
          onZoom: zoomOf(view),
        },
      })),
    [picture, selected, method, lit, systemOf, zoomOf, onMethod],
  )
  // React Flow measures the boxes and reports back; that part has to be kept.
  const [nodes, setNodes] = useState(wanted)
  useEffect(() => {
    setNodes((known) => {
      const measured = new Map(known.map((n) => [n.id, n.measured]))
      return wanted.map((n) => ({ ...n, measured: measured.get(n.id) }))
    })
  }, [wanted])

  const edges = useMemo(() => {
    const boxes = new Map(picture.nodes.map((n) => [n.id, n]))
    return picture.edges.map((e) => edgeOf(e, boxes, lit?.edges.has(e.id)))
  }, [picture, lit])

  // Show everything again when boxes come or go, but not on the way back to a remembered place.
  const shape = picture.nodes.map((n) => n.id).join('|')
  const firstShape = useRef(viewport ? shape : '')
  useEffect(() => {
    if (firstShape.current === shape) return
    firstShape.current = shape
    const frame = requestAnimationFrame(() => void fitView({ padding: 0.08, maxZoom: 1.1 }))
    return () => cancelAnimationFrame(frame)
  }, [shape, fitView])

  return (
    <ReactFlow
      colorMode="dark"
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      {...(viewport ? { defaultViewport: viewport } : { fitView: true, fitViewOptions: { padding: 0.08, maxZoom: 1.1 } })}
      onNodesChange={(changes: NodeChange<CodeFlowNode>[]) => {
        setNodes((ns) => applyNodeChanges(changes.filter((c) => c.type === 'dimensions'), ns))
        // Enter on a focused box selects it too.
        const chosen = changes.find((c) => c.type === 'select' && c.selected)
        if (chosen && 'id' in chosen) onSelect(picture.nodes.find((n) => n.id === chosen.id) ?? null)
      }}
      onMoveEnd={(_, at) => onViewport(at)}
      onNodeDoubleClick={(_, node) => node.data.onZoom?.()}
      onPaneClick={() => onSelect(null)}
      zoomOnDoubleClick={false}
      nodesConnectable={false}
      nodesDraggable={false}
      edgesFocusable={false}
      deleteKeyCode={null}
      multiSelectionKeyCode={null}
      selectionKeyCode={null}
      minZoom={0.1}
      proOptions={{ hideAttribution: true }}
    >
      <Background variant={BackgroundVariant.Dots} gap={22} size={1} color="var(--color-line)" />
      <Controls showInteractive={false} />
    </ReactFlow>
  )
}

function edgeOf(e: CodeEdge, boxes: ReadonlyMap<string, CodeNode>, on: boolean | undefined): Edge {
  const from = boxes.get(e.from)!
  const to = boxes.get(e.to)!
  const box = (n: CodeNode) => ({ position: { x: n.x, y: n.y }, width: n.width, height: n.height })
  const beside = from.x + from.width <= to.x || to.x + to.width <= from.x
  // Boxes in one column: around the side, not behind the boxes in between.
  const stacked = !beside && from.x === to.x
  const sides = stacked ? { sourceHandle: 'from-right', targetHandle: 'to-right' } : beside ? (to.x > from.x ? { sourceHandle: 'from-right', targetHandle: 'to-left' } : { sourceHandle: 'from-left', targetHandle: 'to-right' }) : facingSides(box(from), box(to))
  const color = e.kind === 'inherits' ? '#6b7280' : from.kind === 'unit' || from.kind === 'focus' ? ROLE_COLOR[from.unit.role] : '#8b93a1'
  return {
    id: e.id,
    source: e.from,
    target: e.to,
    ...(stacked ? { type: 'smoothstep', pathOptions: { offset: 16 + Math.min(4, Math.round(Math.abs(to.y - from.y) / 90)) * 7, borderRadius: 10 } } : {}),
    sourceHandle: e.fromMethod ? `out ${e.fromMethod}` : sides.sourceHandle,
    targetHandle: e.toMethod ? `in ${e.toMethod}` : sides.targetHandle,
    markerEnd: { type: e.kind === 'inherits' ? MarkerType.Arrow : MarkerType.ArrowClosed, width: 15, height: 15, color },
    style: { stroke: color, strokeWidth: on ? 2.4 : 1.4, opacity: on === false ? 0.08 : on ? 1 : 0.6, ...(e.kind === 'inherits' ? { strokeDasharray: '2 4' } : e.kind === 'oneOf' ? { strokeDasharray: '7 4' } : e.async ? { strokeDasharray: '6 4' } : {}) },
    ...(e.kind === 'oneOf' && on !== false ? { label: 'one of', labelStyle: { fill: 'var(--color-muted)', fontSize: 10.5 }, labelBgStyle: { fill: 'var(--color-canvas)' }, labelBgPadding: [4, 2] as [number, number] } : {}),
  }
}
