/**
 * SPIKE-ONLY (editor-library evaluation). Lives under canvas-adapter/ because it
 * is the only subtree allowed to import tldraw (the boundary rule). Delete with
 * the rest of the spike once the editor library is chosen.
 */
import { useRef } from 'react'
import { Tldraw, react, createShapeId, type Editor, type TLGeoShape } from 'tldraw'
import 'tldraw/tldraw.css'
import { toRichText } from '@tldraw/tlschema'
import { SPIKE_DND_MIME, type SpikeComponent, type SpikeSelection } from '@/spike/palette'

export function TldrawSpikeCanvas({ onSelect }: { onSelect: (s: SpikeSelection | null) => void }) {
  const editorRef = useRef<Editor | null>(null)
  const onSelectRef = useRef(onSelect)
  onSelectRef.current = onSelect
  const labels = useRef<Map<string, { label: string; type: string }>>(new Map())

  const handleMount = (editor: Editor) => {
    editorRef.current = editor
    editor.user.updateUserPreferences({ colorScheme: 'dark' })
    react('spike-selection', () => {
      const shape = editor.getOnlySelectedShape()
      if (shape && shape.type === 'geo') {
        const meta = labels.current.get(shape.id)
        onSelectRef.current({
          id: shape.id,
          label: meta?.label ?? '(node)',
          type: meta?.type ?? 'geo',
          engine: 'tldraw',
        })
      } else {
        onSelectRef.current(null)
      }
    })
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    const raw = e.dataTransfer.getData(SPIKE_DND_MIME)
    const editor = editorRef.current
    if (!raw || !editor) return
    const item = JSON.parse(raw) as SpikeComponent
    const p = editor.screenToPage({ x: e.clientX, y: e.clientY })
    const id = createShapeId()
    labels.current.set(id, { label: item.label, type: item.type })
    editor.createShape<TLGeoShape>({
      id,
      type: 'geo',
      x: p.x - 90,
      y: p.y - 28,
      props: {
        geo: 'rectangle',
        w: 180,
        h: 56,
        richText: toRichText(item.label),
        color: item.tlColor,
        fill: 'semi',
        size: 'm',
      },
    })
  }

  return (
    <div
      style={{ position: 'absolute', inset: 0 }}
      onDrop={handleDrop}
      onDragOver={(e) => {
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
      }}
    >
      <Tldraw onMount={handleMount} />
    </div>
  )
}
