import { useContext } from 'react'
import {
  HTMLContainer,
  Rectangle2d,
  ShapeUtil,
  T,
  useEditor,
  useValue,
  type RecordProps,
  type TLBaseShape,
} from 'tldraw'
import { resolveShape } from '@/renderer'
import { ArchitectureNodeLookupContext } from './architecture-context'

/**
 * A SINGLE tldraw custom shape backs every architecture component type. Its
 * renderer resolves the concrete React component from the Shape Registry by
 * `nodeType` — so there is no per-type tldraw shape and no switch statement, and
 * the shape components themselves never import tldraw.
 *
 * tldraw props are kept minimal (geometry + ids); all display content is read
 * from the model via the lookup context, keeping the model authoritative.
 */
export interface ArchitectureNodeProps {
  w: number
  h: number
  nodeType: string
  nodeId: string
}

export type ArchitectureNodeShape = TLBaseShape<
  'architecture-node',
  ArchitectureNodeProps
>

/**
 * Register the custom shape with tldraw's type system. In tldraw v5, `TLShape`
 * is derived from the augmentable `TLGlobalShapePropsMap` interface, so this
 * declaration is what makes `architecture-node` a first-class shape type that
 * `ShapeUtil`, the store, and the editor APIs all recognize.
 */
declare module '@tldraw/tlschema' {
  interface TLGlobalShapePropsMap {
    'architecture-node': ArchitectureNodeProps
  }
}

export class ArchitectureNodeUtil extends ShapeUtil<ArchitectureNodeShape> {
  static override type = 'architecture-node' as const
  static override props: RecordProps<ArchitectureNodeShape> = {
    w: T.number,
    h: T.number,
    nodeType: T.string,
    nodeId: T.string,
  }

  override getDefaultProps(): ArchitectureNodeShape['props'] {
    return { w: 210, h: 74, nodeType: 'service', nodeId: '' }
  }

  // Phase 1: nodes can be moved and selected, but not resized or rotated.
  override canResize = () => false
  override hideResizeHandles = () => true
  override hideRotateHandle = () => true
  override canEditInReadonly = () => false

  override getGeometry(shape: ArchitectureNodeShape) {
    return new Rectangle2d({
      width: shape.props.w,
      height: shape.props.h,
      isFilled: true,
    })
  }

  override component(shape: ArchitectureNodeShape) {
    return <ArchitectureNodeView shape={shape} />
  }

  // tldraw v5 renders selection indicators from a Path2D rather than JSX.
  override getIndicatorPath(shape: ArchitectureNodeShape) {
    const path = new Path2D()
    path.roundRect(0, 0, shape.props.w, shape.props.h, 10)
    return path
  }
}

/**
 * Bridges a tldraw shape to a registry-resolved renderer. Hover/selection are
 * read reactively from the editor and passed as plain props, so the underlying
 * shape components stay backend-agnostic.
 */
function ArchitectureNodeView({ shape }: { shape: ArchitectureNodeShape }) {
  const editor = useEditor()
  const lookup = useContext(ArchitectureNodeLookupContext)

  const selected = useValue(
    'selected',
    () => editor.getSelectedShapeIds().includes(shape.id),
    [editor, shape.id],
  )
  const hovered = useValue(
    'hovered',
    () => editor.getHoveredShapeId() === shape.id,
    [editor, shape.id],
  )

  const node = lookup.get(shape.props.nodeId)
  if (!node) return null

  const { component: Component } = resolveShape(node.type)

  return (
    <HTMLContainer style={{ width: shape.props.w, height: shape.props.h }}>
      <Component node={node} selected={selected} hovered={hovered} />
    </HTMLContainer>
  )
}
