/** A region or zone: a box behind the components, held by its name. */
import { NodeResizer, type NodeProps } from '@xyflow/react'
import { Building2, Globe } from 'lucide-react'
import type { ComponentNode } from './aal-mapping'

export const PLACE_COLOR = { region: '#60a5fa', zone: '#2dd4bf' } as const
/** Dragging starts here only, so the space inside still pans and selects. */
export const PLACE_HANDLE = 'place-handle'

export function PlaceNode({ data, selected, draggable }: NodeProps<ComponentNode>) {
  const { kind, lost } = data.place!
  const color = lost ? '#f87171' : data.invalid ? '#f87171' : PLACE_COLOR[kind]
  const Icon = kind === 'region' ? Globe : Building2
  return (
    <div
      data-testid="place"
      data-kind={kind}
      data-lost={lost || undefined}
      style={{
        boxSizing: 'border-box',
        width: '100%',
        height: '100%',
        borderRadius: kind === 'region' ? 16 : 12,
        border: `1.5px ${kind === 'region' && !lost ? 'solid' : 'dashed'} color-mix(in srgb, ${color} ${selected || lost ? 90 : 50}%, transparent)`,
        background: `color-mix(in srgb, ${color} ${lost ? 9 : 5}%, transparent)`,
        fontFamily: 'var(--font-sans)',
      }}
    >
      <NodeResizer isVisible={selected && draggable} minWidth={160} minHeight={110} color={color} handleStyle={{ pointerEvents: 'all', width: 9, height: 9 }} lineStyle={{ pointerEvents: 'all' }} />
      <span
        className={PLACE_HANDLE}
        title={`${kind === 'region' ? 'Region' : 'Zone'}: drag the name to move it with everything inside`}
        style={{ display: 'inline-flex', alignItems: 'center', gap: 6, maxWidth: 'calc(100% - 12px)', margin: 6, padding: '4px 9px', borderRadius: 7, pointerEvents: 'all', cursor: draggable ? 'grab' : 'default', color, background: `color-mix(in srgb, ${color} 14%, var(--color-canvas))`, fontSize: 12, fontWeight: 600, lineHeight: 1.3 }}
      >
        <Icon size={13} style={{ flexShrink: 0 }} />
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{data.name}</span>
        {lost && <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5, fontWeight: 800 }}>LOST</span>}
      </span>
    </div>
  )
}
