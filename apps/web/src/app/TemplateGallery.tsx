/** Modal gallery of bundled starter templates. Picking one creates a new architecture. */
import { useEffect } from 'react'
import { LayoutTemplate, X } from 'lucide-react'
import type { TemplateInfo } from './templates'

export function TemplateGallery({
  templates,
  onPick,
  onClose,
}: {
  templates: readonly TemplateInfo[]
  onPick: (template: TemplateInfo) => void
  onClose: () => void
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div
      role="presentation"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 50,
        display: 'grid',
        placeItems: 'center',
        background: 'rgba(0,0,0,.55)',
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="New from template"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(920px, calc(100vw - 48px))',
          maxHeight: 'calc(100vh - 64px)',
          overflowY: 'auto',
          padding: 20,
          borderRadius: 14,
          border: '1px solid var(--color-line)',
          background: 'var(--color-background)',
          boxShadow: '0 24px 60px rgba(0,0,0,.45)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
          <LayoutTemplate size={18} color="var(--color-accent)" />
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>New from template</h2>
          <div style={{ flex: 1 }} />
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            style={{ border: 0, background: 'transparent', color: 'var(--color-muted)', cursor: 'pointer' }}
          >
            <X size={16} />
          </button>
        </div>
        <p style={{ margin: '0 0 16px', fontSize: 12.5, color: 'var(--color-subtle)' }}>
          Classic system-design problems, each with a ready-to-run traffic scenario. Open one, then Simulate.
        </p>
        <div
          style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 12 }}
        >
          {templates.map((t) => (
            <button
              key={t.id}
              type="button"
              data-testid={`template-${t.id}`}
              onClick={() => onPick(t)}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-start',
                gap: 8,
                padding: 14,
                textAlign: 'left',
                borderRadius: 11,
                border: '1px solid var(--color-line)',
                background: 'var(--color-surface)',
                color: 'var(--color-foreground)',
                cursor: 'pointer',
              }}
            >
              <span style={{ fontSize: 14, fontWeight: 700 }}>{t.title}</span>
              <span style={{ fontSize: 12, color: 'var(--color-muted)', lineHeight: 1.45 }}>{t.description}</span>
              <span style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                {t.tags.map((tag) => (
                  <span
                    key={tag}
                    style={{
                      padding: '2px 7px',
                      borderRadius: 999,
                      border: '1px solid var(--color-line)',
                      fontSize: 10.5,
                      color: 'var(--color-subtle)',
                    }}
                  >
                    {tag}
                  </span>
                ))}
              </span>
              <span style={{ fontSize: 11, color: 'var(--color-subtle)' }}>
                {t.componentCount} components · {t.connectionCount} connections
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
