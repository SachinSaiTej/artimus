/** The boxes of the code levels: classes, the class being looked at, and what lies outside the service. */
import { Fragment } from 'react'
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react'
import { Box, Braces, FileCode, Layers, List, ZoomIn } from 'lucide-react'
import { getComponentTypeDef, type CodeUnit, type CodeUnitRole } from '@artimus/aal-spec'
import { getPresentation } from '../editor/presentation'
import { FOCUS_HEAD, METHOD_ROW, type CodeNode as CodeNodeShape } from './code-graph'

export const ROLE_COLOR: Record<CodeUnitRole, string> = { entry: '#5b9dff', logic: '#a78bfa', data: '#3ecf8e', outside: '#f2b134', other: '#8b93a1' }
const KIND: Record<CodeUnit['kind'], { label: string; icon: typeof Box }> = {
  class: { label: 'Class', icon: Box },
  interface: { label: 'Interface', icon: Braces },
  enum: { label: 'Enum', icon: List },
  record: { label: 'Record', icon: Layers },
  file: { label: 'File', icon: FileCode },
}
export const kindLabel = (unit: CodeUnit): string => KIND[unit.kind].label

export type CodeFlowNode = Node<
  {
    view: CodeNodeShape
    /** Name and type of a system box. */
    system?: { name: string; type: string }
    path?: 'on' | 'off'
    method?: string
    onZoom?: () => void
    onMethod?: (method: string) => void
  },
  'code'
>

const SIDES = [Position.Top, Position.Right, Position.Bottom, Position.Left]
const hidden: React.CSSProperties = { opacity: 0, pointerEvents: 'none' }
const oneLine: React.CSSProperties = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }
const tint = (color: string, percent: number, on = 'transparent') => `color-mix(in srgb, ${color} ${percent}%, ${on})`

export function CodeNodeView({ data, selected }: NodeProps<CodeFlowNode>) {
  const { view, path } = data
  if (view.kind === 'title') {
    return (
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 7, fontFamily: 'var(--font-sans)', fontSize: 13, fontWeight: 700, color: 'var(--color-muted)' }}>
        {view.title} <span style={{ fontSize: 11.5, fontWeight: 500, color: 'var(--color-subtle)' }}>{view.count}</span>
      </div>
    )
  }
  return (
    <div data-code-node={view.kind} data-path={path} style={{ width: '100%', height: '100%', opacity: path === 'off' ? 0.2 : 1, transition: 'opacity .18s ease' }}>
      {SIDES.map((side) => (
        <Fragment key={side}>
          <Handle type="target" id={`to-${side}`} position={side} style={hidden} isConnectable={false} />
          <Handle type="source" id={`from-${side}`} position={side} style={hidden} isConnectable={false} />
        </Fragment>
      ))}
      {view.kind === 'focus' ? <Focus {...data} view={view} /> : <Card {...data} view={view} selected={selected} />}
    </div>
  )
}

function Card({ view, system, selected, onZoom }: CodeFlowNode['data'] & { view: Extract<CodeNodeShape, { kind: 'unit' | 'system' }>; selected: boolean }) {
  const outside = view.kind === 'system'
  const look = outside ? getPresentation(system?.type ?? 'service', getComponentTypeDef(system?.type ?? 'service')?.category) : { icon: KIND[view.unit.kind].icon, accent: ROLE_COLOR[view.unit.role] }
  const Icon = look.icon
  const name = outside ? (system?.name ?? view.component) : view.unit.name
  return (
    <div
      title={outside ? name : `${name} · ${view.unit.file}`}
      style={{ boxSizing: 'border-box', display: 'flex', gap: 10, width: '100%', height: '100%', padding: '9px 6px 8px 12px', borderRadius: 10, border: `1px ${outside ? 'dashed' : 'solid'} ${selected ? look.accent : tint(look.accent, 45)}`, borderLeft: outside ? undefined : `4px solid ${look.accent}`, background: tint(look.accent, 7, 'var(--color-surface)'), color: 'var(--color-foreground)', fontFamily: 'var(--font-sans)', boxShadow: selected ? `0 0 0 2px ${look.accent}` : '0 1px 2px rgba(0,0,0,.4)' }}
    >
      <Icon size={16} color={look.accent} style={{ flexShrink: 0, marginTop: 2 }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ ...oneLine, fontSize: 13, fontWeight: 650, lineHeight: '19px' }}>{name}</div>
        {view.lines.map((l) => <div key={l} title={l} style={{ ...oneLine, fontSize: 11, lineHeight: '17px', color: 'var(--color-muted)', fontFamily: /[()/]/.test(l) ? 'var(--font-mono)' : undefined }}>{l}</div>)}
        {outside && view.lines.length === 0 && <div style={{ fontSize: 11, lineHeight: '17px', color: 'var(--color-subtle)' }}>{look && 'categoryLabel' in look ? look.categoryLabel : ''}</div>}
      </div>
      {onZoom && (
        <button
          type="button"
          className="nodrag"
          aria-label={`Zoom into ${name}`}
          title={`Zoom into ${name}`}
          onClick={(e) => {
            e.stopPropagation()
            onZoom()
          }}
          style={{ display: 'grid', placeItems: 'center', width: 24, height: 24, flexShrink: 0, border: 'none', borderRadius: 6, background: 'transparent', color: 'var(--color-subtle)', cursor: 'pointer' }}
        >
          <ZoomIn size={14} />
        </button>
      )}
    </div>
  )
}

function Focus({ view, method, onMethod }: CodeFlowNode['data'] & { view: Extract<CodeNodeShape, { kind: 'focus' }> }) {
  const { unit, methods } = view
  const { icon: Icon, label } = KIND[unit.kind]
  const color = ROLE_COLOR[unit.role]
  return (
    <div style={{ boxSizing: 'border-box', width: '100%', height: '100%', borderRadius: 12, border: `1px solid ${tint(color, 60)}`, background: tint(color, 6, 'var(--color-surface)'), color: 'var(--color-foreground)', fontFamily: 'var(--font-sans)', boxShadow: '0 8px 24px rgba(0,0,0,.4)', overflow: 'hidden' }}>
      <div style={{ boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: 10, height: FOCUS_HEAD, padding: '0 14px', borderBottom: `1px solid ${tint(color, 30)}` }}>
        <Icon size={19} color={color} style={{ flexShrink: 0 }} />
        <div style={{ minWidth: 0 }}>
          <div style={{ ...oneLine, fontSize: 15, fontWeight: 700 }}>{unit.name}</div>
          <div title={unit.file} style={{ ...oneLine, fontSize: 11, color: 'var(--color-subtle)' }}>{label} · {unit.file}</div>
        </div>
      </div>
      {methods.length === 0 && <div style={{ padding: '9px 14px', fontSize: 12, color: 'var(--color-subtle)' }}>{unit.methods.length > 0 ? 'Only getters and the like' : 'No methods of its own'}</div>}
      {methods.map((m) => (
        <button
          key={m.id}
          type="button"
          className="nodrag"
          aria-pressed={m.id === method}
          title={m.name}
          onClick={(e) => {
            e.stopPropagation()
            onMethod?.(m.id)
          }}
          style={{ position: 'relative', boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: 8, width: '100%', height: METHOD_ROW, padding: '0 14px', border: 'none', background: m.id === method ? tint(color, 26) : 'transparent', color: method && m.id !== method ? 'var(--color-muted)' : 'var(--color-foreground)', fontFamily: 'var(--font-mono)', fontSize: 12, textAlign: 'left', cursor: 'pointer' }}
        >
          <Handle type="target" id={`in ${m.id}`} position={Position.Left} style={hidden} isConnectable={false} />
          <span style={{ ...oneLine, flex: 1, fontStyle: m.abstract ? 'italic' : undefined }}>{m.name}({m.inherited ? '…' : m.params.map((p) => p.name).join(', ')})</span>
          {m.entry && <span style={{ ...oneLine, maxWidth: 170, fontSize: 10.5, color: ROLE_COLOR.entry }}>{m.entry[0]}{m.entry.length > 1 ? ` +${m.entry.length - 1}` : ''}</span>}
          <Handle type="source" id={`out ${m.id}`} position={Position.Right} style={hidden} isConnectable={false} />
        </button>
      ))}
    </div>
  )
}
