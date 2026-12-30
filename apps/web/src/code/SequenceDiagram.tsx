/** A sequence diagram: who takes part across the top, calls in order from top to bottom. */
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Participant, Sequence, SequenceMessage } from './sequence'

const COLUMN = 186
const ROW = 40
const HEAD = 62

export function SequenceDiagram({ sequence, selected, serviceOf, colorOf, onSelect, onOpen }: {
  sequence: Sequence
  selected: number | null
  serviceOf: (architecture: string) => string
  colorOf: (architecture: string) => string
  onSelect: (index: number | null) => void
  onOpen: (participant: Participant) => void
}) {
  const { participants, messages } = sequence
  const column = useMemo(() => new Map(participants.map((p, i) => [p.id, i])), [participants])
  const width = participants.length * COLUMN
  // Which part is on screen, to say where the calls went that are off to the side.
  const box = useRef<HTMLDivElement>(null)
  const [seen, setSeen] = useState({ left: 0, right: Infinity })
  const look = () => {
    const el = box.current
    if (el) setSeen((s) => (s.left === el.scrollLeft && s.right === el.scrollLeft + el.clientWidth ? s : { left: el.scrollLeft, right: el.scrollLeft + el.clientWidth }))
  }
  useEffect(() => {
    look()
    window.addEventListener('resize', look)
    return () => window.removeEventListener('resize', look)
  }, [])
  const center = (id: string) => column.get(id)! * COLUMN + COLUMN / 2
  const color = (p: Participant | undefined) => (p?.architecture ? colorOf(p.architecture) : '#8b93a1')
  const nameOf = (id: string) => participants[column.get(id)!]!.name
  return (
    <div ref={box} data-stage="code" data-testid="sequence" onScroll={look} onClick={() => onSelect(null)} style={{ flex: 1, minWidth: 0, overflow: 'auto', background: 'var(--color-canvas)' }}>
      <div style={{ position: 'relative', width, minHeight: '100%', padding: '0 20px 40px' }}>
        <div style={{ position: 'sticky', top: 0, zIndex: 3, display: 'flex', height: HEAD, background: 'var(--color-canvas)', borderBottom: '1px solid var(--color-line)' }}>
          {participants.map((p) => {
            const inner = (
              <>
                <span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 12.5, fontWeight: 650 }}>{p.name}</span>
                <span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minHeight: 15, fontSize: 10.5, color: 'var(--color-subtle)' }}>{p.architecture ? serviceOf(p.architecture) : ''}</span>
              </>
            )
            const box: React.CSSProperties = { boxSizing: 'border-box', width: COLUMN - 16, height: 46, margin: '8px 8px 0', padding: '5px 8px', borderRadius: 8, border: `1px ${p.kind === 'unit' ? 'solid' : 'dashed'} color-mix(in srgb, ${color(p)} 55%, transparent)`, background: `color-mix(in srgb, ${color(p)} 9%, var(--color-surface))`, color: 'var(--color-foreground)', fontFamily: 'var(--font-sans)', textAlign: 'center' }
            return p.unit ? (
              <button key={p.id} type="button" data-participant title={`Zoom into ${p.name}`} onClick={() => onOpen(p)} style={{ ...box, cursor: 'pointer' }}>{inner}</button>
            ) : (
              <div key={p.id} data-participant title={p.name} style={box}>{inner}</div>
            )
          })}
        </div>
        <div aria-hidden style={{ position: 'absolute', top: HEAD, bottom: 0, left: 20, width }}>
          {participants.map((p) => <div key={p.id} style={{ position: 'absolute', top: 0, bottom: 0, left: center(p.id), borderLeft: `1px dashed color-mix(in srgb, ${color(p)} 35%, transparent)` }} />)}
        </div>
        <ol style={{ position: 'relative', margin: 0, padding: '10px 0 0', listStyle: 'none' }}>
          {messages.map((m, i) => (
            <Row key={i} message={m} from={center(m.from)} to={center(m.to)} width={width} color={m.gap ? '#fbbf24' : color(participants[column.get(m.from)!])} selected={i === selected} label={`${nameOf(m.from)} to ${nameOf(m.to)}: ${m.label}`} onSelect={() => onSelect(i)} seen={seen} onShow={() => box.current?.scrollTo({ left: Math.min(center(m.from), center(m.to)) - COLUMN, behavior: 'smooth' })} />
          ))}
        </ol>
      </div>
    </div>
  )
}

function Row({ message: m, from, to, width, color, selected, label, onSelect, seen, onShow }: { message: SequenceMessage; from: number; to: number; width: number; color: string; selected: boolean; label: string; onSelect: () => void; seen: { left: number; right: number }; onShow: () => void }) {
  const self = from === to
  const left = Math.min(from, to)
  const right = to > from
  const text = `${m.oneOf ? `one of ${m.oneOf.of}: ` : ''}${m.label}${m.gap ? ' · not followed' : m.repeated ? ' · shown above' : ''}`
  // The label gets the room between the two lines; next to its own line there is one column.
  const room = self ? Math.min(COLUMN * 1.6, width - from) : Math.abs(to - from)
  // The rows start 20 pixels in.
  const away = left + 60 > seen.right ? 'right' : Math.max(from, to) + (self ? 60 : 0) < seen.left ? 'left' : null
  const dashes = m.async || m.oneOf ? '5 4' : undefined
  return (
    <li>
      <button
        type="button"
        data-testid="sequence-message"
        aria-label={label}
        aria-pressed={selected}
        onClick={(e) => {
          e.stopPropagation()
          onSelect()
          if (away) onShow()
        }}
        style={{ position: 'relative', display: 'block', width, height: ROW, padding: 0, border: 'none', borderRadius: 6, background: selected ? 'var(--color-accent-muted)' : 'transparent', cursor: 'pointer' }}
      >
        <span title={text} style={{ position: 'absolute', left: self ? from + 34 : left + 8, top: self ? 11 : 4, maxWidth: room - (self ? 44 : 16), overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', padding: '0 4px', borderRadius: 4, background: 'var(--color-canvas)', color: m.gap ? '#fbbf24' : m.repeated ? 'var(--color-subtle)' : 'var(--color-foreground)', fontFamily: 'var(--font-mono)', fontSize: 11, lineHeight: '18px' }}>{text}</span>
        {away && (
          <span data-away={away} style={{ position: 'absolute', top: 11, ...(away === 'right' ? { right: width + 20 - seen.right + 14 } : { left: seen.left - 20 + 14 }), maxWidth: 340, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', padding: '0 6px', borderRadius: 4, background: 'var(--color-canvas)', color: 'var(--color-subtle)', fontFamily: 'var(--font-mono)', fontSize: 11, lineHeight: '18px' }}>
            {away === 'left' ? '← ' : ''}{label}{away === 'right' ? ' →' : ''}
          </span>
        )}
        <svg aria-hidden width={width} height={ROW} style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
          {self ? (
            <>
              <path d={`M${from} 11h26v18h-20`} fill="none" stroke={color} strokeWidth={1.5} strokeDasharray={dashes} />
              <path d={`M${from + 8} 25l-7 4l7 4z`} fill={color} />
            </>
          ) : (
            <>
              <path d={`M${from} 29H${to + (right ? -7 : 7)}`} stroke={color} strokeWidth={1.5} strokeDasharray={dashes} />
              <path d={right ? `M${to - 8} 24.500l8 4.500l-8 4.500z` : `M${to + 8} 24.500l-8 4.500l8 4.500z`} fill={color} />
            </>
          )}
        </svg>
      </button>
    </li>
  )
}
