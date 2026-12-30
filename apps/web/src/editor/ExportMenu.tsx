/** Top-bar Export dropdown: AAL JSON, images, Mermaid, and C4. */
import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Download, FileCode, FileJson, Image, Shapes } from 'lucide-react'

export type ExportFormat = 'json' | 'png' | 'svg' | 'mermaid' | 'c4'

const ITEMS: { format: ExportFormat; label: string; hint: string; icon: typeof FileJson }[] = [
  { format: 'json', label: 'AAL JSON', hint: 'Re-importable; includes unsaved changes', icon: FileJson },
  { format: 'png', label: 'PNG image', hint: 'Whole diagram with the current overlay', icon: Image },
  { format: 'svg', label: 'SVG image', hint: 'Scalable; whole diagram with the current overlay', icon: Shapes },
  { format: 'mermaid', label: 'Mermaid flowchart', hint: 'For GitHub, Notion, and Markdown; names and connections only', icon: FileCode },
  { format: 'c4', label: 'C4 (Structurizr DSL)', hint: 'Context and container views; cannot be imported again', icon: FileCode },
]

export function ExportMenu({
  onExport,
  busy,
}: {
  /** Absent → disabled (document not loaded). */
  onExport?: (format: ExportFormat) => void
  busy?: boolean
}) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const enabled = Boolean(onExport) && !busy

  useEffect(() => {
    if (!open) return
    const onPointer = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('pointerdown', onPointer)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onPointer)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div ref={rootRef} style={{ position: 'relative' }}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        disabled={!enabled}
        aria-haspopup="menu"
        aria-expanded={open}
        title="Export as AAL JSON, an image, Mermaid, or C4"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          padding: '6px 11px',
          borderRadius: 8,
          border: '1px solid var(--color-line)',
          background: 'var(--color-surface)',
          color: enabled ? 'var(--color-muted)' : 'var(--color-subtle)',
          fontSize: 12.5,
          fontWeight: 600,
          cursor: enabled ? 'pointer' : 'default',
          opacity: enabled ? 1 : 0.5,
        }}
      >
        <Download size={15} />
        {busy ? 'Exporting…' : 'Export'}
        <ChevronDown size={13} />
      </button>
      {open && onExport && (
        <div
          role="menu"
          aria-label="Export"
          style={{
            position: 'absolute',
            right: 0,
            top: 'calc(100% + 6px)',
            zIndex: 30,
            minWidth: 250,
            padding: 5,
            borderRadius: 10,
            border: '1px solid var(--color-line)',
            background: 'var(--color-surface)',
            boxShadow: '0 12px 32px rgba(0,0,0,.4)',
          }}
        >
          {ITEMS.map(({ format, label, hint, icon: Icon }) => (
            <button
              key={format}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false)
                onExport(format)
              }}
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 9,
                width: '100%',
                padding: '8px 9px',
                borderRadius: 7,
                border: 0,
                background: 'transparent',
                color: 'var(--color-foreground)',
                textAlign: 'left',
                cursor: 'pointer',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--color-surface-hover)')}
              onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
            >
              <Icon size={15} style={{ marginTop: 1, color: 'var(--color-muted)' }} />
              <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <span style={{ fontSize: 12.5, fontWeight: 600 }}>{label}</span>
                <span style={{ fontSize: 11, color: 'var(--color-subtle)' }}>{hint}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
