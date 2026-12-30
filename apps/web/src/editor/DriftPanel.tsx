/**
 * Where the design and the code differ. The browser cannot read a repository, so the
 * user opens a file that `npm run ingest` just wrote. Each difference is accepted on
 * its own, as an ordinary edit that can be undone.
 */
import { useMemo, useState } from 'react'
import { FolderOpen } from 'lucide-react'
import type { AalCommand, AalDocument } from '@artimus/aal-spec'
import type { DriftItem, DriftKind } from '@artimus/ingest/drift'
import { parseAalText } from '../persistence'
import { panelHeading, panelNote, textButton } from '../project/panel-styles'

type Compare = typeof import('@artimus/ingest/drift')

const SECTIONS: { kind: DriftKind; title: string; accept: string; all: string }[] = [
  { kind: 'onlyCode', title: 'Only in the code', accept: 'Add to the design', all: 'Add all' },
  { kind: 'onlyDesign', title: 'Only in the design', accept: 'Remove from the design', all: 'Remove all' },
  { kind: 'different', title: 'Different', accept: "Use the code's", all: "Use the code's for all" },
]

export function DriftPanel({ doc, onAccept, onFocusEntity }: { doc: AalDocument; onAccept: (commands: AalCommand[]) => void; onFocusEntity: (id: string) => void }) {
  const [opened, setOpened] = useState<{ name: string; fresh: AalDocument; compare: Compare } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const drift = useMemo(() => opened?.compare.driftOf(doc, opened.fresh), [doc, opened])

  const open = async (file: File) => {
    setError(null)
    try {
      const result = parseAalText(await file.text())
      if (!result.ok) return setError(`${file.name} is not a valid AAL file: ${result.errors[0]?.message ?? 'unknown problem'}`)
      setOpened({ name: file.name, fresh: result.aal, compare: await import('@artimus/ingest/drift') })
    } catch (e) {
      console.error('[editor] comparing with the code failed', e)
      setError(`${file.name} could not be read.`)
    }
  }
  const picker = (label: string) => (
    <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7, padding: '8px 12px', borderRadius: 8, border: '1px solid var(--color-line)', background: 'var(--color-surface)', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}>
      <FolderOpen size={14} /> {label}
      <input
        type="file"
        accept=".json,application/json"
        aria-label="File from npm run ingest"
        style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }}
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) void open(file)
        }}
      />
    </label>
  )

  return (
    <div data-testid="drift">
      {!opened && (
        <>
          <p style={{ ...panelNote, marginBottom: 8 }}>Read the code again, then open the file it writes:</p>
          <pre style={{ margin: '0 0 12px', padding: '8px 10px', borderRadius: 8, background: 'var(--color-surface)', overflowX: 'auto', fontFamily: 'var(--font-mono)', fontSize: 11 }}>npm run ingest -- /path/to/repo</pre>
        </>
      )}
      {picker(opened ? 'Open another file' : 'Open the new file')}
      {error && <p role="alert" style={{ ...panelNote, marginTop: 10, color: '#f87171' }}>{error}</p>}
      {opened && drift && (
        <div style={{ marginTop: 14 }}>
          <p role="status" style={{ ...panelNote, marginBottom: 14 }}>
            {drift.items.length === 0 ? `The design matches ${opened.name}.` : `${drift.items.length} ${drift.items.length === 1 ? 'difference' : 'differences'} with ${opened.name}. Nothing changes until you accept it.`}
          </p>
          {drift.matched === 0 && <p style={{ ...panelNote, marginBottom: 14, color: '#fbbf24' }}>No part is in both. Is this the file of another system?</p>}
          {SECTIONS.map(({ kind, title, accept, all }) => {
            const items = drift.items.filter((i) => i.kind === kind)
            if (items.length === 0) return null
            return (
              <section key={kind} aria-label={title} style={{ marginBottom: 18 }}>
                <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
                  <h3 style={panelHeading}>{title}</h3>
                  {items.length > 1 && <button type="button" onClick={() => onAccept(opened.compare.acceptAll(doc, opened.fresh, kind))} style={textButton}>{all}</button>}
                </div>
                {items.map((item) => <Item key={item.id} item={item} accept={accept} onAccept={() => onAccept(item.commands)} onFocusEntity={onFocusEntity} />)}
              </section>
            )
          })}
        </div>
      )}
    </div>
  )
}

function Item({ item, accept, onAccept, onFocusEntity }: { item: DriftItem; accept: string; onAccept: () => void; onFocusEntity: (id: string) => void }) {
  const [entity] = item.entityIds
  return (
    <div data-testid="drift-item" style={{ marginBottom: 8, padding: '8px 10px', borderRadius: 8, border: '1px solid var(--color-line)', background: 'var(--color-surface)' }}>
      {entity ? (
        <button type="button" onClick={() => onFocusEntity(entity)} title="Show it on the diagram" style={{ ...textButton, padding: 0, color: 'var(--color-foreground)', fontSize: 12.5, textAlign: 'left', overflowWrap: 'anywhere' }}>{item.title}</button>
      ) : (
        <div style={{ fontSize: 12.5, fontWeight: 600, overflowWrap: 'anywhere' }}>{item.title}</div>
      )}
      <p style={{ ...panelNote, margin: '3px 0 6px', overflowWrap: 'anywhere' }}>{item.detail}</p>
      <button type="button" onClick={onAccept} aria-label={`${accept}: ${item.title}`} style={{ ...textButton, padding: 0 }}>{accept}</button>
    </div>
  )
}
