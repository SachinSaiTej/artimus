/**
 * Import of a Mermaid flowchart. A flowchart has no component types, so every type is
 * a guess that is shown, with the reason for it, before anything is created.
 */
import { useMemo, useState } from 'react'
import { FileCode, FolderOpen } from 'lucide-react'
import { COMPONENT_CATALOGUE, type AalDocument } from '@artimus/aal-spec'
import { chartToDocument, MAX_MERMAID_LENGTH, parseMermaid } from '../formats/mermaid'
import { inputStyle, labelStyle, smallBtn } from '../editor/panel-styles'
import { panelNote } from '../project/panel-styles'
import { GalleryDialog } from './GalleryDialog'

const EXAMPLE = 'flowchart LR\n  user((User)) --> api[Orders API]\n  api --> db[(Orders DB)]\n  api -.-> kafka[[Kafka]]'
const SHOWN_SKIPPED = 5

export function MermaidDialog({ onCreate, onClose }: { onCreate: (doc: AalDocument) => Promise<void>; onClose: () => void }) {
  const [text, setText] = useState('')
  const [name, setName] = useState<string | null>(null)
  const [fileName, setFileName] = useState('')
  /** Types the user chose, by the id in the chart. */
  const [chosen, setChosen] = useState<ReadonlyMap<string, string>>(new Map())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const result = useMemo(() => (text.trim() ? parseMermaid(text) : null), [text])
  const chart = result?.ok ? result.chart : null
  const title = name ?? (chart?.title || fileName || 'Imported flowchart')
  // What needs a look comes first.
  const rows = chart ? [...chart.nodes].sort((a, b) => Number(a.sure) - Number(b.sure)) : []
  const unsure = rows.filter((n) => !n.sure && !chosen.has(n.id)).length

  const open = async (file: File) => {
    setError(null)
    if (file.size > MAX_MERMAID_LENGTH * 4) return setError('This file is too large.')
    setText(await file.text())
    setFileName(file.name.replace(/\.\w+$/, ''))
    setName(null)
    setChosen(new Map())
  }
  const create = async () => {
    if (!chart) return
    setBusy(true)
    setError(null)
    try {
      await onCreate(chartToDocument(chart, title.trim() || 'Imported flowchart', chosen))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setBusy(false)
    }
  }

  return (
    <GalleryDialog title="Import a Mermaid flowchart" icon={<FileCode size={18} color="var(--color-accent)" />} intro="Paste the text, or open a file. Check the component types before you create the design." onClose={onClose}>
      <div style={{ gridColumn: '1 / -1', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <textarea aria-label="Mermaid text" autoFocus spellCheck={false} value={text} placeholder={EXAMPLE} onChange={(e) => setText(e.target.value)} style={{ ...inputStyle, height: 150, resize: 'vertical', fontFamily: 'var(--font-mono)', fontSize: 12, lineHeight: 1.5 }} />
        <label style={{ ...smallBtn, alignSelf: 'flex-start', position: 'relative' }}>
          <FolderOpen size={14} /> Open a file
          <input
            type="file"
            accept=".mmd,.mermaid,.md,.txt,text/plain,text/markdown"
            aria-label="Mermaid file"
            style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }}
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) open(file).catch(() => setError('This file could not be read.'))
            }}
          />
        </label>
        {(error || (result && !result.ok)) && <p role="alert" style={{ ...panelNote, color: '#f87171' }}>{error ?? (result && !result.ok ? result.error : '')}</p>}
        {chart && (
          <>
            <label>
              <span style={labelStyle}>Name</span>
              <input value={title} maxLength={200} onChange={(e) => setName(e.target.value)} style={inputStyle} />
            </label>
            <p role="status" style={panelNote}>
              {chart.nodes.length} {chart.nodes.length === 1 ? 'component' : 'components'} and {chart.edges.length} {chart.edges.length === 1 ? 'connection' : 'connections'}.{' '}
              {unsure > 0 ? `${unsure} ${unsure === 1 ? 'type is' : 'types are'} unclear and listed first.` : 'Change any type that is wrong.'}
            </p>
            <div style={{ maxHeight: 260, overflowY: 'auto', border: '1px solid var(--color-line)', borderRadius: 9 }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
                <tbody>
                  {rows.map((n) => (
                    <tr key={n.id} data-testid="mermaid-row" style={{ borderBottom: '1px solid var(--color-line)' }}>
                      <th scope="row" style={{ padding: '7px 10px', textAlign: 'left', fontWeight: 600, overflowWrap: 'anywhere' }}>{n.name}</th>
                      <td style={{ padding: '7px 10px', color: n.sure || chosen.has(n.id) ? 'var(--color-subtle)' : '#fbbf24' }}>{chosen.has(n.id) ? 'your choice' : n.because}</td>
                      <td style={{ padding: '5px 8px', width: 210 }}>
                        <select aria-label={`Type of ${n.name}`} value={chosen.get(n.id) ?? n.type} onChange={(e) => setChosen(new Map(chosen).set(n.id, e.target.value))} style={{ ...inputStyle, padding: '5px 7px' }}>
                          {COMPONENT_CATALOGUE.filter((t) => t.simulationBehavior !== 'group').map((t) => <option key={t.type} value={t.type}>{t.label}</option>)}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {chart.skipped.length > 0 && (
              <div data-testid="mermaid-skipped" style={{ ...panelNote, color: '#fbbf24', overflowWrap: 'anywhere' }}>
                Not understood, so left out:
                <ul style={{ margin: '4px 0 0', paddingLeft: 16 }}>
                  {chart.skipped.slice(0, SHOWN_SKIPPED).map((line, i) => <li key={i}>{line}</li>)}
                  {chart.skipped.length > SHOWN_SKIPPED && <li>and {chart.skipped.length - SHOWN_SKIPPED} more</li>}
                </ul>
              </div>
            )}
            <button type="button" onClick={() => void create()} disabled={busy} style={{ ...smallBtn, alignSelf: 'flex-end', padding: '9px 16px', background: 'var(--color-accent)', color: 'var(--color-accent-foreground)', opacity: busy ? 0.7 : 1 }}>
              {busy ? 'Creating…' : 'Create the design'}
            </button>
          </>
        )}
      </div>
    </GalleryDialog>
  )
}
