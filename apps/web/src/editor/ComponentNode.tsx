/** React Flow custom node: an AAL component rendered with its type icon + name. */
import { Handle, Position, type NodeProps } from '@xyflow/react'
import { getComponentTypeDef } from '@artimus/aal-spec'
import { getPresentation } from './presentation'
import type { ComponentNode as ComponentNodeType } from './aal-mapping'

const handleStyle: React.CSSProperties = {
  width: 9,
  height: 9,
  background: 'var(--color-line-strong)',
  border: '2px solid var(--color-surface)',
}

export function ComponentNode({ data, selected }: NodeProps<ComponentNodeType>) {
  const def = getComponentTypeDef(data.type)
  const { icon: Icon, accent, categoryLabel } = getPresentation(data.type, def?.category)
  const ring = data.invalid ? '#f87171' : accent

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        minWidth: 168,
        padding: '10px 14px',
        borderRadius: 10,
        border: `1px solid ${data.invalid ? '#f87171' : 'var(--color-line)'}`,
        borderLeft: `3px solid ${accent}`,
        background: 'var(--color-surface)',
        color: 'var(--color-foreground)',
        fontFamily: 'var(--font-sans)',
        boxShadow: selected
          ? `0 0 0 2px ${ring}, 0 6px 16px rgba(0,0,0,.45)`
          : data.invalid
            ? '0 0 0 1px #f87171, 0 1px 2px rgba(0,0,0,.4)'
            : '0 1px 2px rgba(0,0,0,.4)',
        transition: 'box-shadow .12s ease',
      }}
    >
      <Handle type="target" position={Position.Left} style={handleStyle} />
      <span
        style={{
          display: 'grid',
          placeItems: 'center',
          width: 30,
          height: 30,
          borderRadius: 7,
          background: `color-mix(in srgb, ${accent} 16%, transparent)`,
          color: accent,
          flexShrink: 0,
        }}
      >
        <Icon size={17} strokeWidth={2} />
      </span>
      <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        <span style={{ fontSize: 13, fontWeight: 600, lineHeight: 1.3 }}>{data.name}</span>
        <span style={{ fontSize: 10.5, color: 'var(--color-subtle)', letterSpacing: 0.2 }}>
          {categoryLabel}
        </span>
      </span>
      <Handle type="source" position={Position.Right} style={handleStyle} />
    </div>
  )
}
