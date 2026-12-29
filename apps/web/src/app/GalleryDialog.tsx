/** Modal with a grid of cards to pick from. Escape and clicking outside close it. */
import { useEffect, type ReactNode } from 'react'
import { X } from 'lucide-react'

export function GalleryDialog({
  title,
  icon,
  intro,
  onClose,
  children,
}: {
  title: string
  icon: ReactNode
  intro: string
  onClose: () => void
  children: ReactNode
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
        aria-label={title}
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
          {icon}
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>{title}</h2>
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
          {intro}
        </p>
        <div
          style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 12 }}
        >
          {children}
        </div>
      </div>
    </div>
  )
}

export const galleryCardStyle: React.CSSProperties = {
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
}
