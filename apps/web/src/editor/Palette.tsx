/** Left-rail component palette. Each item is draggable onto the canvas. */
import { useMemo, useState } from 'react'
import { Building2, Globe, Search, type LucideIcon } from 'lucide-react'
import { PLACE_ITEMS } from './places'
import { PLACE_COLOR } from './PlaceNode'
import { getPresentation, PALETTE_GROUPS, EDITOR_DND_MIME } from './presentation'

function onDragStart(event: React.DragEvent, type: string) {
  event.dataTransfer.setData(EDITOR_DND_MIME, JSON.stringify({ type }))
  event.dataTransfer.effectAllowed = 'move'
}

function Item({ type, label, accent, icon: Icon }: { type: string; label: string; accent: string; icon: LucideIcon }) {
  return (
    <div
      draggable
      onDragStart={(e) => onDragStart(e, type)}
      title={`Drag to add a ${label}`}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 9,
        padding: '7px 8px',
        borderRadius: 8,
        border: '1px solid transparent',
        cursor: 'grab',
        userSelect: 'none',
        fontSize: 12.5,
        color: 'var(--color-foreground)',
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.background = 'var(--color-surface-hover)'
        e.currentTarget.style.borderColor = 'var(--color-line)'
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.background = 'transparent'
        e.currentTarget.style.borderColor = 'transparent'
      }}
    >
      <span
        style={{
          display: 'grid',
          placeItems: 'center',
          width: 26,
          height: 26,
          borderRadius: 6,
          background: `color-mix(in srgb, ${accent} 15%, transparent)`,
          color: accent,
          flexShrink: 0,
        }}
      >
        <Icon size={15} strokeWidth={2} />
      </span>
      {label}
    </div>
  )
}

export function Palette({ places = true }: { places?: boolean }) {
  const [query, setQuery] = useState('')

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return PALETTE_GROUPS
    return PALETTE_GROUPS.map((group) => ({
      ...group,
      items: group.items.filter(
        (item) =>
          item.label.toLowerCase().includes(q) ||
          item.type.toLowerCase().includes(q) ||
          group.label.toLowerCase().includes(q),
      ),
    })).filter((group) => group.items.length > 0)
  }, [query])

  const boxes = places ? PLACE_ITEMS.filter((i) => `regions and zones ${i.label} ${i.keywords}`.toLowerCase().includes(query.trim().toLowerCase())) : []

  return (
    <aside
      style={{
        width: 236,
        flexShrink: 0,
        height: '100%',
        overflowY: 'auto',
        borderRight: '1px solid var(--color-line)',
        background: 'var(--color-background)',
        padding: '14px 12px',
      }}
    >
      <div
        style={{
          fontSize: 11,
          textTransform: 'uppercase',
          letterSpacing: 0.6,
          color: 'var(--color-subtle)',
          padding: '0 4px 10px',
        }}
      >
        Components
      </div>

      <div style={{ position: 'relative', marginBottom: 14 }}>
        <Search
          size={14}
          style={{
            position: 'absolute',
            left: 9,
            top: '50%',
            transform: 'translateY(-50%)',
            color: 'var(--color-subtle)',
            pointerEvents: 'none',
          }}
        />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search components…"
          aria-label="Search components"
          style={{
            width: '100%',
            padding: '7px 9px 7px 28px',
            borderRadius: 8,
            border: '1px solid var(--color-line)',
            background: 'var(--color-surface)',
            color: 'var(--color-foreground)',
            fontSize: 12.5,
            fontFamily: 'var(--font-sans)',
            outline: 'none',
            boxSizing: 'border-box',
          }}
        />
      </div>

      {groups.length + boxes.length === 0 && (
        <div style={{ padding: '10px 4px', fontSize: 12.5, color: 'var(--color-subtle)' }}>
          No components match “{query.trim()}”.
        </div>
      )}

      {boxes.length > 0 && (
        <div style={{ marginBottom: 16 }}>
          <div style={{ padding: '0 4px 6px', fontSize: 11, fontWeight: 600, color: 'var(--color-muted)' }}>Regions and zones</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {boxes.map((item) => (
              <Item key={item.type} type={item.type} label={item.label} accent={PLACE_COLOR[item.kind]} icon={item.kind === 'region' ? Globe : Building2} />
            ))}
          </div>
        </div>
      )}

      {groups.map((group) => (
        <div key={group.category} style={{ marginBottom: 16 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 7,
              padding: '0 4px 6px',
              fontSize: 11,
              fontWeight: 600,
              color: 'var(--color-muted)',
            }}
          >
            <span
              style={{
                width: 7,
                height: 7,
                borderRadius: 2,
                background: group.accent,
              }}
            />
            {group.label}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {group.items.map((item) => {
              const { icon: Icon, accent } = getPresentation(item.type, item.category)
              return <Item key={item.type} type={item.type} label={item.label} accent={accent} icon={Icon} />
            })}
          </div>
        </div>
      ))}
    </aside>
  )
}
