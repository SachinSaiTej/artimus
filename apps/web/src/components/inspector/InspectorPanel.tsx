import type { ReactNode } from 'react'
import { MousePointerSquareDashed } from 'lucide-react'
import type { ArchitectureEdge, ArchitectureNode } from '@/types'
import { resolveShape } from '@/renderer'
import { findNodeById } from '@/models/architecture'
import { useArchitectureStore } from '@/store'
import { useSelectedEdge, useSelectedNode } from '@/hooks/useSelection'
import { Badge } from '@/components/ui/badge'

/**
 * Read-only inspector for the current selection. Phase 1 exposes no editing —
 * this reflects the model, exercising selection end-to-end. Type label/accent
 * come from the shape registry, so the inspector and canvas never disagree.
 */
export function InspectorPanel() {
  const node = useSelectedNode()
  const edge = useSelectedEdge()

  return (
    <aside className="flex h-full w-80 shrink-0 flex-col border-l border-[var(--color-line)] bg-[var(--color-background)]">
      <div className="flex h-11 shrink-0 items-center border-b border-[var(--color-line)] px-4 text-xs font-semibold uppercase tracking-wide text-[var(--color-subtle)]">
        Inspector
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {node ? (
          <NodeInspector node={node} />
        ) : edge ? (
          <EdgeInspector edge={edge} />
        ) : (
          <EmptyState />
        )}
      </div>
    </aside>
  )
}

function EmptyState() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
      <MousePointerSquareDashed
        size={28}
        className="text-[var(--color-subtle)]"
        aria-hidden
      />
      <p className="text-sm text-[var(--color-muted)]">
        Select a node or connection to inspect its details.
      </p>
    </div>
  )
}

function NodeInspector({ node }: { node: ArchitectureNode }) {
  const definition = resolveShape(node.type)
  const meta = node.metadata

  return (
    <div className="flex flex-col">
      <EntityHeader
        title={node.label}
        badge={definition.label}
        accent={definition.accent}
      />
      <Section title="Overview">
        <Field label="Type" value={definition.label} />
        {meta?.status ? <Field label="Status" value={meta.status} /> : null}
        {meta?.technology ? (
          <Field label="Technology" value={meta.technology} />
        ) : null}
        {meta?.environment ? (
          <Field label="Environment" value={meta.environment} />
        ) : null}
        {meta?.cloudProvider ? (
          <Field label="Cloud" value={meta.cloudProvider} />
        ) : null}
      </Section>

      {meta?.description ? (
        <Section title="Description">
          <p className="text-sm leading-relaxed text-[var(--color-muted)]">
            {meta.description}
          </p>
        </Section>
      ) : null}

      {meta?.tags && meta.tags.length > 0 ? (
        <Section title="Tags">
          <div className="flex flex-wrap gap-1.5">
            {meta.tags.map((tag) => (
              <Badge key={tag} variant="accent">
                {tag}
              </Badge>
            ))}
          </div>
        </Section>
      ) : null}

      <Section title="Identity">
        <Field label="ID" mono value={node.id} />
        <Field
          label="Position"
          mono
          value={`${Math.round(node.x)}, ${Math.round(node.y)}`}
        />
      </Section>
    </div>
  )
}

function EdgeInspector({ edge }: { edge: ArchitectureEdge }) {
  const architecture = useArchitectureStore((s) => s.architecture)
  const from = findNodeById(architecture, edge.from)
  const to = findNodeById(architecture, edge.to)
  const meta = edge.metadata

  return (
    <div className="flex flex-col">
      <EntityHeader
        title={edge.label ?? 'Connection'}
        badge="Connection"
        accent="#94a3b8"
      />
      <Section title="Route">
        <Field label="From" value={from?.label ?? edge.from} />
        <Field label="To" value={to?.label ?? edge.to} />
        {meta?.protocol ? <Field label="Protocol" value={meta.protocol} /> : null}
        {typeof meta?.async === 'boolean' ? (
          <Field label="Delivery" value={meta.async ? 'Async' : 'Sync'} />
        ) : null}
        {edge.style?.line ? <Field label="Line" value={edge.style.line} /> : null}
      </Section>

      {meta?.description ? (
        <Section title="Description">
          <p className="text-sm leading-relaxed text-[var(--color-muted)]">
            {meta.description}
          </p>
        </Section>
      ) : null}

      <Section title="Identity">
        <Field label="ID" mono value={edge.id} />
      </Section>
    </div>
  )
}

function EntityHeader({
  title,
  badge,
  accent,
}: {
  title: string
  badge: string
  accent: string
}) {
  return (
    <div className="flex flex-col gap-2 border-b border-[var(--color-line)] px-4 py-4">
      <div className="flex items-center gap-2">
        <span
          className="h-2.5 w-2.5 rounded-full"
          style={{ backgroundColor: accent }}
        />
        <Badge variant="outline">{badge}</Badge>
      </div>
      <h2 className="text-base font-semibold text-[var(--color-foreground)]">
        {title}
      </h2>
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2 border-b border-[var(--color-line)] px-4 py-4">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--color-subtle)]">
        {title}
      </h3>
      <div className="flex flex-col gap-2">{children}</div>
    </section>
  )
}

function Field({
  label,
  value,
  mono,
}: {
  label: string
  value: string
  mono?: boolean
}) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <span className="shrink-0 text-xs text-[var(--color-subtle)]">{label}</span>
      <span
        className={`min-w-0 truncate text-right text-sm text-[var(--color-foreground)] ${
          mono ? 'font-mono text-xs' : ''
        }`}
        title={value}
      >
        {value}
      </span>
    </div>
  )
}
