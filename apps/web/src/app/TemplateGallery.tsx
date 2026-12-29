/** Modal gallery of bundled starter templates. Picking one creates a new architecture. */
import { LayoutTemplate } from 'lucide-react'
import { GalleryDialog, galleryCardStyle } from './GalleryDialog'
import type { TemplateInfo } from './templates'
import { SAMPLE_PROJECT } from './sample-project'

export function TemplateGallery({
  templates,
  onPick,
  onPickProject,
  onClose,
}: {
  templates: readonly TemplateInfo[]
  onPick: (template: TemplateInfo) => void
  onPickProject: () => void
  onClose: () => void
}) {
  return (
    <GalleryDialog
      title="New from template"
      icon={<LayoutTemplate size={18} color="var(--color-accent)" />}
      intro="Classic system-design problems, each with a ready-to-run traffic scenario. Open one, then Simulate."
      onClose={onClose}
    >
      {templates.map((t) => (
        <button
          key={t.id}
          type="button"
          data-testid={`template-${t.id}`}
          onClick={() => onPick(t)}
          style={galleryCardStyle}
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
      <button type="button" data-testid="sample-project" onClick={onPickProject} style={galleryCardStyle}>
        <span style={{ fontSize: 14, fontWeight: 700 }}>{SAMPLE_PROJECT.name} (whole project)</span>
        <span style={{ fontSize: 12, color: 'var(--color-muted)', lineHeight: 1.45 }}>{SAMPLE_PROJECT.description}</span>
        <span style={{ fontSize: 11, color: 'var(--color-subtle)' }}>Creates a new project with {SAMPLE_PROJECT.serviceCount} architectures</span>
      </button>
    </GalleryDialog>
  )
}
