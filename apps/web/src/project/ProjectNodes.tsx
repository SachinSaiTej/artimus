/** The boxes of the project view: services, Kafka topics, and systems outside the project. */
import { Fragment } from 'react'
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react'
import { Boxes, ChevronDown, ChevronRight, Radio } from 'lucide-react'
import { getComponentTypeDef } from '@artimus/aal-spec'
import { getPresentation } from '../editor/presentation'
import { PART_HEIGHT, type ViewNode } from './visible-graph'

export type ProjectNode = Node<{ view: ViewNode; color: string; expanded: boolean; path?: 'on' | 'off'; /** Load while simulating. */ badge?: { text: string; color: string; down?: boolean }; onToggle: (service: string) => void }, 'project'>

const SIDES = [Position.Top, Position.Right, Position.Bottom, Position.Left]
const handle: React.CSSProperties = { opacity: 0, pointerEvents: 'none' }
const tint = (color: string, percent: number, on = 'transparent') => `color-mix(in srgb, ${color} ${percent}%, ${on})`

function presentationOf(type: string) {
  return getPresentation(type, getComponentTypeDef(type)?.category)
}

function frame(path: 'on' | 'off' | undefined, selected: boolean, color: string): React.CSSProperties {
  return {
    boxSizing: 'border-box',
    width: '100%',
    height: '100%',
    border: `1px solid ${tint(color, 55)}`,
    background: tint(color, 9, 'var(--color-surface)'),
    color: 'var(--color-foreground)',
    fontFamily: 'var(--font-sans)',
    opacity: path === 'off' ? 0.18 : 1,
    transform: path === 'on' ? 'scale(1.06)' : undefined,
    boxShadow: path === 'on' || selected ? `0 0 0 2px ${color}, 0 8px 20px rgba(0,0,0,.45)` : '0 1px 2px rgba(0,0,0,.4)',
    transition: 'box-shadow .12s ease, opacity .18s ease, transform .18s ease',
  }
}

const oneLine: React.CSSProperties = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }
const small: React.CSSProperties = { fontSize: 10.5, color: 'var(--color-subtle)' }

export function ProjectNodeView({ data, selected }: NodeProps<ProjectNode>) {
  return (
    <div data-path={data.path} data-kind={data.view.kind === 'service' && data.view.faded ? 'neighbour' : data.view.kind} style={{ width: '100%', height: '100%' }}>
      {SIDES.map((side) => (
        <Fragment key={side}>
          <Handle type="target" id={`to-${side}`} position={side} style={handle} isConnectable={false} />
          <Handle type="source" id={`from-${side}`} position={side} style={handle} isConnectable={false} />
        </Fragment>
      ))}
      <Box {...data} selected={selected} />
      {data.badge && (
        <span data-testid="load-badge" style={{ position: 'absolute', top: -10, right: 8, padding: '2px 7px', borderRadius: 999, border: `1px solid ${data.badge.color}`, background: data.badge.down ? data.badge.color : 'var(--color-background)', color: data.badge.down ? '#0b0c0e' : data.badge.color, fontFamily: 'var(--font-sans)', fontSize: 11, fontWeight: 700, whiteSpace: 'nowrap' }}>{data.badge.text}</span>
      )}
    </div>
  )
}

function Box({ view, color, expanded, path, onToggle, selected }: ProjectNode['data'] & { selected: boolean }) {
  if (view.kind === 'topic') {
    return (
      <div style={{ ...frame(path, selected, color), borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7, padding: '0 14px' }}>
        <Radio size={13} color={color} style={{ flexShrink: 0 }} />
        <span style={{ ...oneLine, fontFamily: 'var(--font-mono)', fontSize: 11.5, fontWeight: 600 }}>{view.topic.name}</span>
      </div>
    )
  }
  if (view.kind === 'outside') {
    const { icon: Icon } = presentationOf(view.system.type)
    return (
      <div style={{ ...frame(path, selected, color), borderStyle: 'dashed', borderRadius: 10, display: 'flex', alignItems: 'center', gap: 9, padding: '0 12px' }}>
        <Icon size={15} color="var(--color-muted)" style={{ flexShrink: 0 }} />
        <span style={{ minWidth: 0 }}>
          <span style={{ ...oneLine, display: 'block', fontSize: 12.5, fontWeight: 600 }}>{view.system.name}</span>
          <span style={small}>Outside this project</span>
        </span>
      </div>
    )
  }
  const { service } = view
  if (view.faded) {
    return (
      <div title={`${service.name} is not selected`} style={{ ...frame(path, selected, color), opacity: path === 'off' ? 0.12 : 0.55, borderStyle: 'dashed', borderRadius: 10, display: 'grid', placeItems: 'center', padding: '0 12px' }}>
        <span style={{ ...oneLine, maxWidth: '100%', fontSize: 12.5, fontWeight: 600 }}>{service.name}</span>
      </div>
    )
  }
  const jobs = service.flows.filter((f) => f.kind === 'schedule').length
  const apis = service.flows.filter((f) => f.kind === 'http' || f.kind === 'grpc').length
  const facts = [count(apis, 'API'), count(jobs, 'job'), count(service.parts.length, 'part')].filter(Boolean).join(' · ')
  return (
    <div style={{ ...frame(path, selected, color), borderLeft: `4px solid ${color}`, borderRadius: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, height: 60, padding: '0 8px 0 12px' }}>
        <Boxes size={18} color={color} style={{ flexShrink: 0 }} />
        <span style={{ minWidth: 0, flex: 1 }}>
          <span style={{ ...oneLine, display: 'block', fontSize: 13.5, fontWeight: 700 }}>{service.name}</span>
          <span style={{ ...small, ...oneLine, display: 'block' }}>{facts}</span>
        </span>
        {service.parts.length > 0 && (
          <button
            type="button"
            className="nodrag"
            aria-expanded={expanded}
            aria-label={`${expanded ? 'Hide' : 'Show'} what is inside ${service.name}`}
            title={expanded ? 'Hide its databases and other parts' : 'Show its databases and other parts'}
            onClick={(e) => {
              e.stopPropagation()
              onToggle(service.id)
            }}
            style={{ display: 'grid', placeItems: 'center', width: 26, height: 26, flexShrink: 0, border: 'none', borderRadius: 6, background: 'transparent', color: 'var(--color-muted)', cursor: 'pointer' }}
          >
            {expanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
          </button>
        )}
      </div>
      {expanded && (
        <ul style={{ margin: 0, padding: '5px 12px 6px', listStyle: 'none', borderTop: `1px solid ${tint(color, 30)}` }}>
          {service.parts.map((p) => {
            const { icon: Icon, accent } = presentationOf(p.type)
            return (
              <li key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 7, height: PART_HEIGHT, fontSize: 11.5 }}>
                <Icon size={13} color={accent} style={{ flexShrink: 0 }} />
                <span style={oneLine}>{p.name}</span>
                {p.note && <span style={{ ...small, marginLeft: 'auto', whiteSpace: 'nowrap' }}>{p.note}</span>}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

function count(n: number, what: string): string {
  return n === 0 ? '' : `${n} ${what}${n === 1 ? '' : 's'}`
}
