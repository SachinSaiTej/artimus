/**
 * The design as AAL text, next to the diagram. The text follows the diagram, and a
 * valid edit changes the diagram as one step that can be undone. While the text has a
 * mistake the diagram keeps its last valid state.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import type { AalDocument } from '@artimus/aal-spec'
import { exportArchitectureJson, parseAalText } from '../persistence/io'
import { panelNote, textButton } from '../project/panel-styles'
import { changedText, withoutCodeNotes, withCodeNotes } from './text-edit'

const WAIT_MS = 500
const SHOWN_PROBLEMS = 5

export function TextPanel({ doc, readOnly, onApply }: { doc: AalDocument; readOnly: boolean; onApply: (doc: AalDocument) => void }) {
  const { shown, hidden } = useMemo(() => withoutCodeNotes(doc), [doc])
  const current = useMemo(() => exportArchitectureJson(shown), [shown])
  /** What is typed. Null: the text follows the diagram. */
  const [draft, setDraft] = useState<string | null>(null)
  const [problems, setProblems] = useState<string[]>([])
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  /** The diagram's text that the draft was started from, or last agreed with. */
  const base = useRef(current)
  const applying = useRef(false)
  const [conflict, setConflict] = useState(false)
  useEffect(() => () => clearTimeout(timer.current), [])
  useEffect(() => {
    if (draft === null || applying.current) {
      base.current = current
      applying.current = false
    } else if (current !== base.current) setConflict(true)
  }, [current, draft])

  const apply = (text: string, leaving: boolean, force = false) => {
    clearTimeout(timer.current)
    if (conflict && !force) return
    const result = parseAalText(text)
    if (!result.ok) return setProblems(result.errors.map((e) => e.message))
    setProblems([])
    setConflict(false)
    const next = withCodeNotes(result.aal, hidden)
    if (changedText(next, doc)) {
      applying.current = true
      onApply(next)
    }
    if (leaving) setDraft(null)
  }
  const discard = () => {
    clearTimeout(timer.current)
    setDraft(null)
    setProblems([])
    setConflict(false)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, height: '100%' }}>
      <p style={panelNote}>
        {readOnly ? 'This design is shared, so the text can only be read.' : 'Edit the text and the diagram follows. Undo works for both.'}
        {hidden.names.length > 0 && ` ${hidden.names.join(' and ')} found in the code are left out here and kept.`}
      </p>
      <textarea
        aria-label="AAL text"
        aria-invalid={problems.length > 0}
        readOnly={readOnly}
        spellCheck={false}
        autoComplete="off"
        wrap="off"
        value={draft ?? current}
        onChange={(e) => {
          const text = e.target.value
          setDraft(text)
          clearTimeout(timer.current)
          timer.current = setTimeout(() => apply(text, false), WAIT_MS)
        }}
        onBlur={() => draft !== null && apply(draft, true)}
        style={{ flex: 1, minHeight: 160, resize: 'none', padding: 10, borderRadius: 8, border: `1px solid ${problems.length > 0 ? '#f87171' : 'var(--color-line)'}`, background: 'var(--color-surface)', color: 'var(--color-foreground)', fontFamily: 'var(--font-mono)', fontSize: 11.5, lineHeight: 1.5, tabSize: 2, outline: 'none' }}
      />
      {conflict && (
        <div role="alert" style={{ ...panelNote, color: '#fbbf24' }}>
          The diagram changed while this text had a problem.
          {problems.length === 0 && draft !== null && <button type="button" onClick={() => apply(draft, true, true)} style={textButton}>Use my text</button>}
        </div>
      )}
      {problems.length > 0 && (
        <div role="alert" data-testid="text-problems" style={{ ...panelNote, color: '#f87171', maxHeight: 130, overflowY: 'auto', overflowWrap: 'anywhere' }}>
          The diagram is unchanged until this is fixed:
          <ul style={{ margin: '4px 0 0', paddingLeft: 16 }}>
            {problems.slice(0, SHOWN_PROBLEMS).map((p, i) => <li key={i}>{p}</li>)}
            {problems.length > SHOWN_PROBLEMS && <li>and {problems.length - SHOWN_PROBLEMS} more</li>}
          </ul>
        </div>
      )}
      {(problems.length > 0 || conflict) && <button type="button" onClick={discard} style={{ ...textButton, alignSelf: 'flex-start' }}>Back to the diagram's text</button>}
    </div>
  )
}
