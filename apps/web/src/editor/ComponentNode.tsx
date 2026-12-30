/** React Flow custom node: an AAL component rendered with its type icon + name. */
import { Handle, Position, type NodeProps } from '@xyflow/react'
import { ArrowUpRight, NotebookPen, ZoomIn } from 'lucide-react'
import { getComponentTypeDef } from '@artimus/aal-spec'
import { getPresentation } from './presentation'
import { PLACE_COLOR } from './PlaceNode'
import { TypeIcon } from './technology'
import { STATUS_COLOR, formatUtilization } from './sim-view'
import type { ComponentNode as ComponentNodeType } from './aal-mapping'

const handleStyle: React.CSSProperties = {
  width: 9,
  height: 9,
  background: 'var(--color-line-strong)',
  border: '2px solid var(--color-surface)',
}

export function ComponentNode({ data, selected }: NodeProps<ComponentNodeType>) {
  if (data.neighbour?.lines) return <NeighbourNode name={data.name} lines={data.neighbour.lines} path={data.path} onOpen={data.neighbour.open} />

  const def = getComponentTypeDef(data.type)
  const { icon: Icon, accent, categoryLabel } = getPresentation(data.type, def?.category)
  const sim = data.sim
  const simColor = sim ? (sim.utilization === null ? '#64748b' : STATUS_COLOR[sim.status]) : null
  const outage = data.fault === 'outage'
  const impacted = data.fault === 'impacted'
  const diffColor = data.diff === 'added' ? '#34d399' : data.diff === 'changed' ? '#fbbf24' : null
  const onPath = data.path === 'on'
  const ring = diffColor ?? (data.invalid ? '#f87171' : (simColor ?? accent))

  return (
    <div
      data-path={data.path}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        minWidth: 168,
        padding: '10px 14px',
        borderRadius: 10,
        border: outage
          ? '1px dashed #f87171'
          : data.neighbour && !data.invalid && !simColor
          ? '1px dashed var(--color-line-strong)'
          : `1px solid ${data.invalid ? '#f87171' : impacted ? '#fbbf24' : simColor ?? 'var(--color-line)'}`,
        borderLeft: `3px solid ${simColor ?? accent}`,
        background: 'var(--color-surface)',
        color: 'var(--color-foreground)',
        opacity: data.path === 'off' ? 0.18 : outage ? 0.55 : data.neighbour && !data.path && !selected ? 0.7 : 1,
        transform: onPath ? 'scale(1.1)' : undefined,
        fontFamily: 'var(--font-sans)',
        boxShadow: onPath
          ? '0 0 0 2px var(--color-accent), 0 10px 24px rgba(0,0,0,.5)'
          : selected
          ? `0 0 0 2px ${ring}, 0 6px 16px rgba(0,0,0,.45)`
          : diffColor
            ? `0 0 0 2px ${diffColor}, 0 1px 2px rgba(0,0,0,.4)`
          : data.invalid
            ? '0 0 0 1px #f87171, 0 1px 2px rgba(0,0,0,.4)'
            : simColor
              ? `0 0 0 1px ${simColor}, 0 1px 2px rgba(0,0,0,.4)`
              : '0 1px 2px rgba(0,0,0,.4)',
        transition: 'box-shadow .12s ease, opacity .18s ease, transform .18s ease',
      }}
    >
      <Handle type="target" position={Position.Left} style={handleStyle} />
      <TypeIcon logo={data.technology?.logo} icon={Icon} accent={accent} />
      <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        <span style={{ fontSize: 13, fontWeight: 600, lineHeight: 1.3 }}>{data.name}</span>
        <span style={{ fontSize: 10.5, color: 'var(--color-subtle)', letterSpacing: 0.2, ...(data.technology ? { maxWidth: 160 } : {}) }}>
          <span title={data.technology?.label} style={{ display: 'inline-block', maxWidth: '100%', marginRight: 6, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', verticalAlign: 'bottom' }}>
            {data.technology?.label ?? categoryLabel}
          </span>
          {data.decision && (
            <span role="img" aria-label="Has a decision note" title={data.decision} style={{ marginRight: 6, color: 'var(--color-accent)' }}>
              <NotebookPen size={11} style={{ verticalAlign: -1 }} />
            </span>
          )}
          {data.schedule && <span style={{ marginRight: 6, fontWeight: 600, color: accent }}>{data.schedule}</span>}
          {data.runsIn && (
            <span title={`Runs in ${data.runsIn.names.join(', ')}`} style={{ marginRight: 6, whiteSpace: 'nowrap', fontWeight: 600, color: PLACE_COLOR.zone }}>
              {data.runsIn.label}
            </span>
          )}
          {data.spof && (
            <span
              title="Single point of failure: every request depends on it and it has one replica"
              style={{ marginRight: 6, fontWeight: 800, fontFamily: 'var(--font-mono)', color: '#fb923c' }}
            >
              SPOF
            </span>
          )}
          {data.unused && (
            <span
              title="The code can call this, but no API or job was found that does."
              style={{ marginRight: 6, fontWeight: 800, fontFamily: 'var(--font-mono)', color: 'var(--color-muted)' }}
            >
              UNUSED?
            </span>
          )}
          {data.stale && (
            <span
              title="Not found in the source on the last ingest. Delete it if it is gone."
              style={{ marginRight: 6, fontWeight: 800, fontFamily: 'var(--font-mono)', color: '#fbbf24' }}
            >
              STALE
            </span>
          )}
        </span>
      </span>
      {data.neighbour && <OpenButton name={data.neighbour.name} onOpen={data.neighbour.open} />}
      {data.zoom && !data.neighbour && <OpenButton name={data.name} onOpen={data.zoom} zoom />}
      {outage ? (
        <span
          style={{
            marginLeft: 'auto',
            flexShrink: 0,
            padding: '2px 7px',
            borderRadius: 999,
            fontSize: 10.5,
            fontWeight: 800,
            letterSpacing: 0.4,
            fontFamily: 'var(--font-mono)',
            color: '#f87171',
            background: 'color-mix(in srgb, #f87171 18%, transparent)',
          }}
          title="Component is down (fault injected)"
        >
          DOWN
        </span>
      ) : (
        sim && (
          <span
            style={{
              marginLeft: 'auto',
              flexShrink: 0,
              padding: '2px 7px',
              borderRadius: 999,
              fontSize: 10.5,
              fontWeight: 700,
              fontFamily: 'var(--font-mono)',
              color: simColor ?? 'var(--color-muted)',
              background: `color-mix(in srgb, ${simColor ?? '#64748b'} 18%, transparent)`,
            }}
            title="Utilization (ρ = arrival / capacity)"
          >
            {formatUtilization(sim.utilization)}
          </span>
        )
      )}
      <Handle type="source" position={Position.Right} style={handleStyle} />
    </div>
  )
}

function OpenButton({ name, onOpen, zoom }: { name: string; onOpen: () => void; zoom?: boolean }) {
  const label = zoom ? `Zoom into ${name}` : `Open ${name}`
  return (
    <button
      type="button"
      className="nodrag"
      title={zoom ? `${label}: its classes and methods` : label}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation()
        onOpen()
      }}
      style={{ display: 'grid', placeItems: 'center', width: 24, height: 24, marginLeft: 'auto', flexShrink: 0, border: 'none', borderRadius: 6, background: 'transparent', color: 'var(--color-accent)', cursor: 'pointer' }}
    >
      {zoom ? <ZoomIn size={14} /> : <ArrowUpRight size={15} />}
    </button>
  )
}

/** Another service of the project, by name only. Not part of this document. */
function NeighbourNode({ name, lines, path, onOpen }: { name: string; lines: string[]; path?: 'on' | 'off'; onOpen: () => void }) {
  return (
    <div data-testid="neighbour" data-path={path} style={{ boxSizing: 'border-box', width: '100%', height: '100%', borderRadius: 10, border: `1px dashed ${path === 'on' ? 'var(--color-accent)' : 'var(--color-line-strong)'}`, background: 'var(--color-canvas)', opacity: path === 'off' ? 0.18 : path === 'on' ? 1 : 0.7 }}>
      <Handle type="target" position={Position.Left} isConnectable={false} style={{ opacity: 0 }} />
      <button
        type="button"
        title={`Open ${name}`}
        aria-label={`Open ${name}`}
        onClick={onOpen}
        style={{ display: 'block', width: '100%', height: '100%', padding: '7px 11px', border: 'none', borderRadius: 10, background: 'transparent', color: 'var(--color-foreground)', fontFamily: 'var(--font-sans)', textAlign: 'left', cursor: 'pointer', pointerEvents: 'all' }}
      >
        <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12.5, fontWeight: 600, lineHeight: '20px' }}>
          {name} <ArrowUpRight size={13} color="var(--color-accent)" />
        </span>
        {lines.map((l) => (
          <span key={l} title={l} style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 10.5, lineHeight: '16px', color: 'var(--color-muted)' }}>{l}</span>
        ))}
      </button>
      <Handle type="source" position={Position.Right} isConnectable={false} style={{ opacity: 0 }} />
    </div>
  )
}
