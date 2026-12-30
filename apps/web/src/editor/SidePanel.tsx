/** A panel in the place of the palette, for something that is looked at on the diagram. */
import { X } from 'lucide-react'

export function SidePanel({ title, width = 300, onClose, children }: { title: string; width?: number; onClose: () => void; children: React.ReactNode }) {
  return (
    <aside aria-label={title} style={{ width, flexShrink: 0, display: 'flex', flexDirection: 'column', borderRight: '1px solid var(--color-line)', background: 'var(--color-background)', color: 'var(--color-foreground)', fontFamily: 'var(--font-sans)' }}>
      <header style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '12px 14px 8px' }}>
        <span style={{ flex: 1, fontSize: 13.5, fontWeight: 700 }}>{title}</span>
        <button type="button" onClick={onClose} title="Close" aria-label={`Close ${title}`} style={{ display: 'grid', placeItems: 'center', width: 26, height: 26, borderRadius: 6, border: 'none', background: 'transparent', color: 'var(--color-muted)', cursor: 'pointer' }}>
          <X size={15} />
        </button>
      </header>
      <div style={{ flex: 1, overflowY: 'auto', padding: '4px 14px 16px' }}>{children}</div>
    </aside>
  )
}
