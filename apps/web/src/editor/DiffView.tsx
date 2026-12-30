/** Renders an AalDiff: what changed between a snapshot and the current architecture. */
import type { AalDiff, DiffEntityRef, FieldChange } from '@artimus/aal-spec'

const KIND_LABEL: Record<DiffEntityRef['kind'], string> = {
  document: 'Document',
  system: 'System',
  component: 'Component',
  connection: 'Connection',
  group: 'Group',
  requestType: 'Request type',
  scenario: 'Scenario',
}

export function DiffView({ diff, label }: { diff: AalDiff; label: string }) {
  return (
    <div data-testid="diff-view" style={{ fontSize: 12, lineHeight: 1.45 }}>
      <div style={{ color: 'var(--color-subtle)', marginBottom: 8 }}>
        Changes from <strong style={{ color: 'var(--color-foreground)' }}>{label}</strong> → current
      </div>
      {diff.isEmpty && <div style={{ color: 'var(--color-subtle)' }}>No differences (layout ignored).</div>}
      <Section title="Added" tone="#34d399" items={diff.added} />
      <Section title="Removed" tone="#f87171" items={diff.removed} />
      {diff.changed.length > 0 && (
        <div style={{ marginBottom: 10 }}>
          <SectionTitle title={`Changed (${diff.changed.length})`} tone="#fbbf24" />
          {diff.changed.map((c) => (
            <div key={`${c.kind}:${c.id}`} style={rowStyle}>
              <div style={{ fontWeight: 600 }}>{entityLabel(c)}</div>
              {c.fieldPaths.map((f) => (
                <div key={f.path} style={{ color: 'var(--color-muted)', fontFamily: 'var(--font-mono)', fontSize: 11 }}>
                  {f.path}: {show(f.before)} → {show(f.after)}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function Section({ title, tone, items }: { title: string; tone: string; items: DiffEntityRef[] }) {
  if (items.length === 0) return null
  return (
    <div style={{ marginBottom: 10 }}>
      <SectionTitle title={`${title} (${items.length})`} tone={tone} />
      {items.map((e) => (
        <div key={`${e.kind}:${e.id}`} style={rowStyle}>
          {entityLabel(e)}
        </div>
      ))}
    </div>
  )
}

function SectionTitle({ title, tone }: { title: string; tone: string }) {
  return <div style={{ fontWeight: 700, color: tone, marginBottom: 4 }}>{title}</div>
}

function entityLabel(e: DiffEntityRef): string {
  return `${KIND_LABEL[e.kind]} · ${e.name ?? e.id}`
}

function show(value: FieldChange['before']): string {
  if (value === undefined) return '∅'
  const text = typeof value === 'string' ? `"${value}"` : JSON.stringify(value)
  return text.length > 60 ? `${text.slice(0, 57)}…` : text
}

const rowStyle: React.CSSProperties = {
  padding: '6px 8px',
  borderRadius: 7,
  border: '1px solid var(--color-line)',
  background: 'var(--color-surface)',
  marginBottom: 4,
}
