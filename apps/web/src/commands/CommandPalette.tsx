/** ⌘K: find and run anything on this page, or open another design. */
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import { findCommands, type Command } from './commands'

const OPEN_EVENT = 'artimus:commands'
const MOST_SHOWN = 60
const SHORTCUT = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Ctrl K'

export function CommandPalette({ commands, more }: { commands: () => Command[]; /** Loaded each time the palette opens. */ more?: () => Promise<Command[]> }) {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    // One dialog at a time: a question that is open waits for its answer first.
    const show = () => {
      if (!document.querySelector('dialog[open], [aria-modal="true"]')) setOpen(true)
    }
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'k') return
      e.preventDefault()
      show()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener(OPEN_EVENT, show)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener(OPEN_EVENT, show)
    }
  }, [])
  const close = useCallback(() => setOpen(false), [])
  return open ? <PaletteDialog commands={commands} more={more} onClose={close} /> : null
}

function PaletteDialog({ commands, more, onClose }: { commands: () => Command[]; more?: () => Promise<Command[]>; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const listId = useId()
  const [here] = useState(commands)
  const [loaded, setLoaded] = useState<Command[] | null>(more ? null : [])
  /** Enter was pressed before the designs were there: runs the first match once they are. */
  const [waiting, setWaiting] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const moreRef = useRef(more)

  useEffect(() => {
    const dialog = dialogRef.current
    dialog?.showModal()
    let cancelled = false
    moreRef.current?.().then(
      (list) => !cancelled && setLoaded(list),
      (error: unknown) => {
        console.error('[commands] loading designs failed', error)
        if (!cancelled) setLoaded([])
      },
    )
    return () => {
      cancelled = true
      dialog?.close()
    }
  }, [])

  const found = useMemo(() => findCommands([...here, ...(loaded ?? [])], query), [here, loaded, query])
  const shown = found.slice(0, MOST_SHOWN)
  const current = Math.min(active, shown.length - 1)
  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [current, query])

  const run = (command: Command | undefined) => {
    if (!command) return setWaiting(loaded === null)
    // Closed first, so that what the command opens gets the focus.
    dialogRef.current?.close()
    onClose()
    command.run()
  }

  const runRef = useRef(run)
  useEffect(() => {
    runRef.current = run
  })
  useEffect(() => {
    if (!waiting || loaded === null) return
    setWaiting(false)
    runRef.current(findCommands([...here, ...loaded], query)[0])
  }, [waiting, loaded, here, query])

  return (
    <dialog
      ref={dialogRef}
      aria-label="Commands"
      // Not left to the browser: its `close` event comes late, and would shut a palette opened again right after Esc.
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      onKeyDown={(e) => {
        // The page underneath must not react to keys pressed here.
        e.stopPropagation()
        const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
        if (step !== 0 && shown.length > 0) {
          e.preventDefault()
          setActive((current + step + shown.length) % shown.length)
        } else if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
          e.preventDefault()
          run(shown[current])
        } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
          e.preventDefault()
          onClose()
        }
      }}
      style={{ width: 'min(600px, calc(100vw - 40px))', margin: '12vh auto auto', padding: 0, borderRadius: 13, border: '1px solid var(--color-line-strong)', background: 'var(--color-elevated)', color: 'var(--color-foreground)', fontFamily: 'var(--font-sans)', boxShadow: '0 24px 60px rgba(0,0,0,.5)', overflow: 'hidden' }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '0 14px', borderBottom: '1px solid var(--color-line)' }}>
        <Search size={16} color="var(--color-subtle)" />
        <input
          autoFocus
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={shown[current] ? `${listId}-${current}` : undefined}
          aria-label="Search commands"
          placeholder="Type what you want to do or open…"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setActive(0)
            setWaiting(false)
          }}
          style={{ flex: 1, minWidth: 0, padding: '14px 0', border: 'none', outline: 'none', background: 'transparent', color: 'inherit', fontFamily: 'inherit', fontSize: 14.5 }}
        />
      </div>
      <ul ref={listRef} id={listId} role="listbox" aria-label="Commands" style={{ maxHeight: 'min(420px, 56vh)', margin: 0, padding: 6, overflowY: 'auto', listStyle: 'none' }}>
        {shown.map((command, i) => (
          <li
            key={command.id}
            id={`${listId}-${i}`}
            role="option"
            aria-selected={i === current}
            onMouseMove={() => setActive(i)}
            onClick={() => run(command)}
            style={{ display: 'flex', alignItems: 'baseline', gap: 10, padding: '8px 10px', borderRadius: 8, fontSize: 13, cursor: 'pointer', background: i === current ? 'var(--color-accent-muted)' : 'transparent' }}
          >
            <span style={{ width: 56, flexShrink: 0, fontSize: 11, color: 'var(--color-subtle)' }}>{command.group}</span>
            <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 500 }}>{command.label}</span>
            {command.hint && <span style={{ marginLeft: 'auto', flexShrink: 0, maxWidth: '40%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 11.5, color: 'var(--color-subtle)' }}>{command.hint}</span>}
          </li>
        ))}
      </ul>
      {shown.length === 0 && <div role="status" style={{ padding: '6px 16px 16px', fontSize: 13, color: 'var(--color-subtle)' }}>{loaded === null ? 'Loading your designs…' : `Nothing matches “${query.trim()}”.`}</div>}
      {found.length > shown.length && <div style={{ padding: '8px 16px', borderTop: '1px solid var(--color-line)', fontSize: 11.5, color: 'var(--color-subtle)' }}>{found.length - shown.length} more. Keep typing to narrow it down.</div>}
    </dialog>
  )
}

/** Opens the palette of the page it is on. */
export function CommandButton() {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(OPEN_EVENT))}
      title={`Find and run anything (${SHORTCUT})`}
      aria-label="Commands"
      style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 10px', borderRadius: 8, border: '1px solid var(--color-line)', background: 'var(--color-surface)', color: 'var(--color-muted)', fontFamily: 'var(--font-sans)', fontSize: 12, whiteSpace: 'nowrap', cursor: 'pointer' }}
    >
      <Search size={14} /> {SHORTCUT}
    </button>
  )
}
