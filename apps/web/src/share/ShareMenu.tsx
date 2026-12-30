/** Share button: explains what the link reveals, then copies it. */
import { useEffect, useRef, useState } from 'react'
import { Link2 } from 'lucide-react'
import type { AalDocument } from '@artimus/aal-spec'
import { hasDecisions } from '../editor/decision'
import { createShareLink, type ShareLink } from './link'

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])

export function ShareMenu({ getDocument }: { getDocument: () => AalDocument | null }) {
  const [open, setOpen] = useState(false)
  const [includeCode, setIncludeCode] = useState(false)
  const [includeDecisions, setIncludeDecisions] = useState(false)
  const [notes, setNotes] = useState(false)
  const [link, setLink] = useState<ShareLink | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const fieldRef = useRef<HTMLInputElement>(null)
  const getDocumentRef = useRef(getDocument)
  getDocumentRef.current = getDocument

  useEffect(() => {
    if (!open) return
    let cancelled = false
    setLink(null)
    setError(null)
    setCopied(false)
    const doc = getDocumentRef.current()
    if (doc) {
      setNotes(hasDecisions(doc))
      const { origin, pathname } = window.location
      createShareLink(doc, { baseUrl: `${origin}${pathname}`, includeCode, includeDecisions }).then(
        (made) => !cancelled && setLink(made),
        () => !cancelled && setError('The link could not be made. Use Export → AAL JSON instead.'),
      )
    }
    return () => {
      cancelled = true
    }
  }, [open, includeCode, includeDecisions])

  useEffect(() => {
    if (!open) return
    const onPointer = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('pointerdown', onPointer)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onPointer)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  const copy = async () => {
    if (!link) return
    try {
      await navigator.clipboard.writeText(link.url)
      setCopied(true)
    } catch {
      fieldRef.current?.select()
      setError('Your browser blocked copying. The link is selected: copy it yourself.')
    }
  }

  return (
    <div ref={rootRef} style={{ position: 'relative' }}>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-haspopup="dialog" aria-expanded={open} title="Make a read-only link to this design" style={buttonStyle}>
        <Link2 size={15} />
        Share
      </button>
      {open && (
        <div role="dialog" aria-label="Share" style={popoverStyle}>
          <div style={{ fontWeight: 700, marginBottom: 6 }}>Share a read-only link</div>
          <p style={{ margin: '0 0 10px', color: 'var(--color-muted)' }}>
            Anyone with the link can see the whole design, including component and API names. You cannot take it back. Later changes are not in it.
          </p>
          <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', marginBottom: 10, cursor: 'pointer' }}>
            <input type="checkbox" checked={includeCode} onChange={(e) => setIncludeCode(e.target.checked)} style={{ marginTop: 2 }} />
            <span>Also include file names, line numbers, and database queries from your code</span>
          </label>
          {notes && (
            <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', marginBottom: 10, cursor: 'pointer' }}>
              <input type="checkbox" checked={includeDecisions} onChange={(e) => setIncludeDecisions(e.target.checked)} style={{ marginTop: 2 }} />
              <span>Also include your decision notes</span>
            </label>
          )}
          {error && <div role="alert" style={{ color: '#f87171', marginBottom: 8 }}>{error}</div>}
          {link?.tooLong ? (
            <div data-testid="share-too-long" style={{ color: '#fbbf24' }}>
              This design is too large for a link: chat and email programs would cut it off. Use Export → AAL JSON and send the file.
            </div>
          ) : (
            link && (
              <>
                <input ref={fieldRef} aria-label="Link" readOnly value={link.url} onFocus={(e) => e.target.select()} style={fieldStyle} />
                <button type="button" onClick={copy} style={copyStyle}>
                  {copied ? 'Copied' : 'Copy link'}
                </button>
                {LOCAL_HOSTS.has(window.location.hostname) && (
                  <div style={{ marginTop: 8, color: '#fbbf24' }}>Artimus is running on your computer, so this link only works here.</div>
                )}
              </>
            )
          )}
        </div>
      )}
    </div>
  )
}

const buttonStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  padding: '6px 11px',
  borderRadius: 8,
  border: '1px solid var(--color-line)',
  background: 'var(--color-surface)',
  color: 'var(--color-muted)',
  fontSize: 12.5,
  fontWeight: 600,
  cursor: 'pointer',
}
const popoverStyle: React.CSSProperties = {
  position: 'absolute',
  right: 0,
  top: 'calc(100% + 6px)',
  zIndex: 30,
  width: 320,
  padding: 14,
  borderRadius: 10,
  border: '1px solid var(--color-line)',
  background: 'var(--color-surface)',
  boxShadow: '0 12px 32px rgba(0,0,0,.4)',
  fontFamily: 'var(--font-sans)',
  fontSize: 12.5,
  lineHeight: 1.5,
  color: 'var(--color-foreground)',
}
const fieldStyle: React.CSSProperties = {
  width: '100%',
  boxSizing: 'border-box',
  padding: '7px 9px',
  marginBottom: 8,
  borderRadius: 7,
  border: '1px solid var(--color-line)',
  background: 'var(--color-background)',
  color: 'var(--color-muted)',
  fontFamily: 'var(--font-mono)',
  fontSize: 11,
}
const copyStyle: React.CSSProperties = {
  width: '100%',
  padding: '8px 14px',
  borderRadius: 8,
  border: '1px solid var(--color-line)',
  background: 'var(--color-accent)',
  color: 'var(--color-accent-foreground)',
  fontFamily: 'var(--font-sans)',
  fontSize: 12.5,
  fontWeight: 600,
  cursor: 'pointer',
}
