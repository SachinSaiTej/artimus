/** Left-rail component palette. Each item is draggable onto the canvas. */
import { useMemo, useState } from 'react'
import { Building2, ChevronDown, ChevronRight, Globe, Search, type LucideIcon } from 'lucide-react'
import { productsFor, type ProductDef } from '@artimus/aal-spec'
import { PLACE_ITEMS } from './places'
import { PLACE_COLOR } from './PlaceNode'
import { logoOf, TypeIcon } from './technology'
import { getPresentation, PALETTE_GROUPS, EDITOR_DND_MIME } from './presentation'

function onDragStart(event: React.DragEvent, type: string, product?: string) {
  event.dataTransfer.setData(EDITOR_DND_MIME, JSON.stringify({ type, ...(product ? { product } : {}) }))
  event.dataTransfer.effectAllowed = 'move'
}

const dragRow: React.CSSProperties = { borderRadius: 8, border: '1px solid transparent', cursor: 'grab', userSelect: 'none', color: 'var(--color-foreground)' }
const highlight = (on: boolean) => (e: React.MouseEvent<HTMLElement>) => {
  e.currentTarget.style.background = on ? 'var(--color-surface-hover)' : 'transparent'
  e.currentTarget.style.borderColor = on ? 'var(--color-line)' : 'transparent'
}

/** `products`: the ones to list below it. `onToggle` is there when it has any. */
function Item({ type, label, accent, icon, products = [], onToggle }: { type: string; label: string; accent: string; icon: LucideIcon; products?: ProductDef[]; onToggle?: () => void }) {
  const open = products.length > 0
  return (
    <div>
      <div
        draggable
        onDragStart={(e) => onDragStart(e, type)}
        title={`Drag to add a ${label}`}
        style={{ ...dragRow, display: 'flex', alignItems: 'center', gap: 9, padding: '7px 8px', fontSize: 12.5 }}
        onMouseEnter={highlight(true)}
        onMouseLeave={highlight(false)}
      >
        <TypeIcon icon={icon} accent={accent} size={26} />
        {label}
        {onToggle && (
          <button type="button" aria-expanded={open} aria-label={`Products for ${label}`} title="Choose a product" onClick={onToggle} style={{ display: 'grid', placeItems: 'center', width: 22, height: 22, marginLeft: 'auto', border: 'none', borderRadius: 6, background: 'transparent', color: 'var(--color-subtle)', cursor: 'pointer' }}>
            {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </button>
        )}
      </div>
      {products.map((product) => (
        <div
          key={product.id}
          draggable
          onDragStart={(e) => onDragStart(e, type, product.id)}
          title={`Drag to add ${product.name} as a ${label}`}
          style={{ ...dragRow, display: 'flex', gap: 8, marginLeft: 14, padding: '6px 8px' }}
          onMouseEnter={highlight(true)}
          onMouseLeave={highlight(false)}
        >
          {product.cloud && <TypeIcon logo={logoOf(Object.values(product.services))} icon={icon} accent={accent} size={26} />}
          <span style={{ minWidth: 0 }}>
            <span style={{ display: 'block', fontSize: 12.5, fontWeight: 600 }}>{product.name}</span>
            <span style={{ display: 'block', fontSize: 11, lineHeight: 1.4, color: 'var(--color-subtle)' }}>{product.when}</span>
          </span>
        </div>
      ))}
    </div>
  )
}

const matchingProducts = (type: string, query: string) => (query ? productsFor(type).filter((p) => p.name.toLowerCase().includes(query)) : [])

export function Palette({ places = true }: { places?: boolean }) {
  const [query, setQuery] = useState('')
  const [opened, setOpened] = useState<string | null>(null)

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return PALETTE_GROUPS
    return PALETTE_GROUPS.map((group) => ({
      ...group,
      items: group.items.filter(
        (item) =>
          item.label.toLowerCase().includes(q) ||
          item.type.toLowerCase().includes(q) ||
          matchingProducts(item.type, q).length > 0 ||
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
              const all = productsFor(item.type)
              // A product that was searched for is shown right away.
              const found = matchingProducts(item.type, query.trim().toLowerCase())
              const products = opened === item.type ? all : found
              return <Item key={item.type} type={item.type} label={item.label} accent={accent} icon={Icon} products={products} onToggle={all.length > 0 ? () => setOpened(opened === item.type ? null : item.type) : undefined} />
            })}
          </div>
        </div>
      ))}
    </aside>
  )
}
