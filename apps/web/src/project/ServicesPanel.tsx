/** Which services the project view shows, and what could not be connected. */
import { serviceNode, type ProjectGraph } from './project-graph'
import { panelHeading, panelNote, panelTitle, rowButton, textButton } from './panel-styles'

export function ServicesPanel({
  graph,
  colors,
  hidden,
  neighbours,
  onHiddenChange,
  onNeighboursChange,
  onSelectService,
  onLink,
  onUnlink,
}: {
  graph: ProjectGraph
  colors: ReadonlyMap<string, string>
  hidden: ReadonlySet<string>
  neighbours: boolean
  onHiddenChange: (ids: string[]) => void
  onNeighboursChange: (on: boolean) => void
  onSelectService: (id: string) => void
  onLink: (key: string, service: string) => void
  onUnlink: (key: string) => void
}) {
  const ids = graph.services.map((s) => s.id)
  const nameOf = (id: string) => graph.services.find((s) => s.id === id)?.name ?? id
  const shown = ids.filter((id) => !hidden.has(id)).length
  return (
    <aside aria-label="Services" style={{ width: 236, flexShrink: 0, overflowY: 'auto', padding: '14px 12px', borderRight: '1px solid var(--color-line)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
        <h2 style={panelTitle}>Services</h2>
        <span style={{ fontSize: 12, color: 'var(--color-subtle)' }}>{shown === ids.length ? ids.length : `${shown} of ${ids.length}`}</span>
        <div style={{ flex: 1 }} />
        <button type="button" onClick={() => onHiddenChange([])} style={textButton}>All</button>
        <button type="button" onClick={() => onHiddenChange(ids)} style={textButton}>None</button>
      </div>
      {graph.services.map((s) => (
        <div key={s.id} style={{ display: 'flex', alignItems: 'center' }}>
          <input
            type="checkbox"
            aria-label={`Show ${s.name}`}
            checked={!hidden.has(s.id)}
            onChange={() => onHiddenChange(hidden.has(s.id) ? ids.filter((id) => hidden.has(id) && id !== s.id) : [...ids.filter((id) => hidden.has(id)), s.id])}
            style={{ accentColor: colors.get(serviceNode(s.id)), cursor: 'pointer' }}
          />
          <button type="button" onClick={() => onSelectService(s.id)} style={{ ...rowButton, overflowWrap: 'anywhere', color: hidden.has(s.id) ? 'var(--color-subtle)' : 'var(--color-foreground)' }}>{s.name}</button>
        </div>
      ))}
      {shown > 0 && shown < ids.length && (
        <label style={{ display: 'flex', gap: 7, marginTop: 8, padding: '8px 0 0', borderTop: '1px solid var(--color-line)', fontSize: 12.5, lineHeight: 1.4, cursor: 'pointer' }}>
          <input type="checkbox" checked={neighbours} onChange={(e) => onNeighboursChange(e.target.checked)} style={{ accentColor: 'var(--color-accent)' }} />
          Show who else they talk to
        </label>
      )}

      {(graph.unmatched.length > 0 || graph.linked.length > 0) && (
        <section aria-label="Not connected" style={{ marginTop: 22 }}>
          {graph.unmatched.length > 0 && (
            <>
              <h2 style={{ ...panelTitle, marginBottom: 4 }}>
                Not connected <span style={{ fontSize: 12, fontWeight: 400, color: 'var(--color-subtle)' }}>{graph.unmatched.length}</span>
              </h2>
              <p style={{ ...panelNote, marginBottom: 8 }}>No service here matches these. Outside companies belong in this list.</p>
            </>
          )}
          {graph.unmatched.map((u) => (
            <div key={u.key} style={{ marginBottom: 8, padding: '8px 9px', borderRadius: 8, border: '1px solid var(--color-line)', background: 'var(--color-surface)' }}>
              <div style={{ overflowWrap: 'anywhere', fontFamily: 'var(--font-mono)', fontSize: 11.5, fontWeight: 600 }}>{u.title}</div>
              <p style={{ ...panelNote, fontSize: 11.5 }}>{u.detail}</p>
              {u.linkable && (
                <select
                  aria-label={`Link ${u.title} to a service`}
                  value=""
                  onChange={(e) => onLink(u.key, e.target.value)}
                  style={{ width: '100%', marginTop: 6, padding: '4px 6px', borderRadius: 6, border: '1px solid var(--color-line)', background: 'var(--color-background)', color: 'var(--color-muted)', fontFamily: 'var(--font-sans)', fontSize: 12 }}
                >
                  <option value="" disabled>Link to a service…</option>
                  {graph.services.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              )}
            </div>
          ))}
          {graph.linked.length > 0 && (
            <>
              <h3 style={{ ...panelHeading, marginTop: 14 }}>Linked by you</h3>
              {graph.linked.map((l) => (
                <div key={l.key} style={{ display: 'flex', alignItems: 'baseline', gap: 6, fontSize: 12 }}>
                  <span style={{ flex: 1, overflowWrap: 'anywhere' }}>{l.title} → {nameOf(l.service)}</span>
                  <button type="button" aria-label={`Undo the link for ${l.title}`} onClick={() => onUnlink(l.key)} style={textButton}>Undo</button>
                </div>
              ))}
            </>
          )}
        </section>
      )}
    </aside>
  )
}
