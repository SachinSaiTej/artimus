/** Left-rail component palette. Each item is draggable onto the canvas. */
import { useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import { getPresentation, PALETTE_GROUPS, EDITOR_DND_MIME } from './presentation'

function onDragStart(event: React.DragEvent, type: string) {
  event.dataTransfer.setData(EDITOR_DND_MIME, JSON.stringify({ type }))
  event.dataTransfer.effectAllowed = 'move'
}

export function Palette() {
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

      {groups.length === 0 && (
        <div style={{ padding: '10px 4px', fontSize: 12.5, color: 'var(--color-subtle)' }}>
          No components match “{query.trim()}”.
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
              return (
                <div
                  key={item.type}
                  draggable
                  onDragStart={(e) => onDragStart(e, item.type)}
                  title={`Drag to add a ${item.label}`}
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
                  {item.label}
                </div>
              )
            })}
          </div>
        </div>
      ))}
    </aside>
  )
}
