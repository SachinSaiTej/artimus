/**
 * The guide on top of the app: everything but the current target is darkened, and a card
 * says what to do. The app underneath stays fully usable; only the card takes clicks.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft, ArrowRight, Check, X } from 'lucide-react'
import { bringIntoView, find, placeCard, valueOf, visibleBox, type Box } from './find'
import type { EditorState, Guide, GuideView } from './types'

const LOOK_EVERY_MS = 160
/** Long enough to notice that the step worked. */
const TICK_MS = 750
const LOST_AFTER_MS = 2500
const MARGIN = 6

export function GuideLayer({ guide, next, editorState, onFinished, onAgain }: { guide: Guide; next?: Guide; editorState: () => EditorState | null; onFinished: () => void; onAgain: () => void }) {
  const [at, setAt] = useState(0)
  const [boxes, setBoxes] = useState<Box[]>([])
  const [passed, setPassed] = useState<'no' | 'now' | 'before'>('no')
  const [lost, setLost] = useState(false)
  /** A modal dialog lies above everything outside it, so the guide moves in. */
  const [host, setHost] = useState<Element>(document.body)
  const [failed, setFailed] = useState<string | null>(null)
  const step = guide.steps[at]
  const go = (to: number) => {
    setPassed('no')
    setLost(false)
    setFailed(null)
    setAt(to)
  }

  // Looks at the page instead of being told by every part of the app.
  useEffect(() => {
    const moveIn = () => setHost(document.querySelector('dialog:modal') ?? document.body)
    if (!step) {
      setBoxes([])
      const timer = setInterval(moveIn, LOOK_EVERY_MS)
      return () => clearInterval(timer)
    }
    const view: GuideView = { get editor() { return editorState() }, see: (t) => find(t) !== null, value: valueOf }
    const scrolledTo = new Set<Element>()
    let first = true
    let over = false
    let missingSince: number | null = null
    const look = () => {
      moveIn()
      const targets = typeof step.target === 'function' ? step.target(view) : (step.target ?? [])
      const elements = targets.map(find).filter((e) => e !== null)
      for (const e of elements) {
        if (scrolledTo.has(e)) continue
        scrolledTo.add(e)
        const { top, bottom } = e.getBoundingClientRect()
        const box = visibleBox(e)
        if (!box || box.height < Math.min(bottom - top, 60)) bringIntoView(e)
      }
      const found = elements.map(visibleBox).filter((b) => b !== null)
      setBoxes((old) => (JSON.stringify(old) === JSON.stringify(found) ? old : found))
      missingSince = targets.length > 0 && elements.length === 0 ? (missingSince ?? Date.now()) : null
      setLost(missingSince !== null && Date.now() - missingSince > LOST_AFTER_MS)
      if (!over && step.done?.(view)) {
        over = true
        setPassed(first ? 'before' : 'now')
      }
      first = false
    }
    look()
    const timer = setInterval(look, LOOK_EVERY_MS)
    return () => clearInterval(timer)
  }, [step, editorState])

  useEffect(() => {
    if (passed !== 'now') return
    const timer = setTimeout(() => go(at + 1), TICK_MS)
    return () => clearTimeout(timer)
  }, [passed, at])

  const finished = !step
  useEffect(() => {
    if (finished) onFinished()
  }, [finished, onFinished])

  const card = useRef<HTMLElement>(null)
  const [size, setSize] = useState({ width: 330, height: 190 })
  useLayoutEffect(() => {
    if (!card.current) return
    const observer = new ResizeObserver(() => card.current && setSize({ width: card.current.offsetWidth, height: card.current.offsetHeight }))
    observer.observe(card.current)
    return () => observer.disconnect()
  }, [host])
  const place = placeCard(boxes, size, { width: innerWidth, height: innerHeight })
  const holes = boxes.map((b) => ({ x: b.x - MARGIN, y: b.y - MARGIN, width: b.width + 2 * MARGIN, height: b.height + 2 * MARGIN }))
  const explains = step && !step.done

  return createPortal(
    <div data-guide style={{ position: 'fixed', inset: 0, zIndex: 1000, pointerEvents: 'none', fontFamily: 'var(--font-sans)', viewTransitionName: 'guide' }}>
      <svg aria-hidden width="100%" height="100%" style={{ position: 'absolute', inset: 0 }}>
        <defs>
          <mask id="guide-holes">
            <rect width="100%" height="100%" fill="white" />
            {holes.map((h, i) => <rect key={i} className="guide-hole" {...h} rx={10} fill="black" />)}
          </mask>
        </defs>
        {holes.length > 0 && <rect data-testid="guide-shade" width="100%" height="100%" fill="rgba(3,4,8,.62)" mask="url(#guide-holes)" />}
      </svg>
      {holes.map((h, i) => <div key={i} data-testid="guide-target" className="guide-ring" style={{ left: h.x, top: h.y, width: h.width, height: h.height }} />)}

      <section
        ref={card}
        aria-label="Guide"
        data-testid="guide"
        // Menus of the app close on a press outside them; this one is not meant for them.
        onPointerDown={(e) => e.stopPropagation()}
        style={{ position: 'absolute', left: 0, top: 0, transform: `translate(${place.x}px, ${place.y}px)`, transition: 'transform .28s cubic-bezier(.3,.7,.2,1)', boxSizing: 'border-box', width: 330, maxWidth: 'calc(100vw - 32px)', padding: 16, borderRadius: 14, border: '1px solid var(--color-accent)', background: 'var(--color-elevated)', color: 'var(--color-foreground)', boxShadow: '0 18px 50px rgba(0,0,0,.55)', pointerEvents: 'auto' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, fontSize: 11.5, color: 'var(--color-muted)' }}>
          <span style={{ flex: 1 }}>{guide.title} · {finished ? 'done' : `step ${at + 1} of ${guide.steps.length}`}</span>
          <a href="#/features" aria-label="End the guide" title="End the guide" style={{ display: 'grid', color: 'var(--color-subtle)' }}><X size={15} /></a>
        </div>
        <div aria-hidden style={{ height: 3, marginBottom: 12, borderRadius: 2, background: 'var(--color-line)' }}>
          <div style={{ width: `${(at / guide.steps.length) * 100}%`, height: '100%', borderRadius: 2, background: 'var(--color-accent)', transition: 'width .3s ease' }} />
        </div>
        <div aria-live="polite">
          <h2 style={{ display: 'flex', alignItems: 'center', gap: 7, margin: 0, fontSize: 15, fontWeight: 700 }}>
            {(passed === 'now' || finished) && <Check size={17} color="#34d399" />}
            {finished ? 'You did it' : step.title}
          </h2>
          <p data-testid={finished ? 'guide-learned' : undefined} style={{ margin: '6px 0 0', fontSize: 13, lineHeight: 1.55, color: 'var(--color-muted)' }}>{finished ? guide.learned : step.text}</p>
          {passed === 'before' && <p style={note}>This is already done, so you can go on.</p>}
          {lost && passed === 'no' && <p style={note}>What this step points at is not on screen. Go back and do the step before, or skip this one.</p>}
          {failed && <p role="alert" style={{ ...note, color: '#f87171' }}>{failed}</p>}
        </div>
        {step?.action && passed === 'no' && (
          <button type="button" onClick={() => void Promise.resolve().then(step.action!.run).catch((e) => setFailed(String(e instanceof Error ? e.message : e)))} style={{ ...primary, marginTop: 12 }}>{step.action.label}</button>
        )}
        <footer style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 14 }}>
          {finished ? (
            <>
              {next && <a href={`#/learn/${next.id}`} style={primary}>Next: {next.title} <ArrowRight size={14} /></a>}
              <a href="#/features" style={plainButton}>All features</a>
              <button type="button" onClick={onAgain} style={plainButton}>Start again</button>
            </>
          ) : (
            <>
              {at > 0 && <button type="button" onClick={() => go(at - 1)} style={plainButton}><ArrowLeft size={14} /> Back</button>}
              <span style={{ flex: 1 }} />
              {explains || passed === 'before' ? (
                <button type="button" onClick={() => go(at + 1)} style={primary}>Next <ArrowRight size={14} /></button>
              ) : (
                passed === 'no' && <button type="button" onClick={() => go(at + 1)} style={plainButton}>Skip</button>
              )}
            </>
          )}
        </footer>
        {at === 0 && !finished && <p style={{ ...note, color: 'var(--color-subtle)' }}>This is a practice copy. Nothing here touches your projects, and refreshing starts it again.</p>}
      </section>
    </div>,
    host,
  )
}

const note: React.CSSProperties = { margin: '10px 0 0', fontSize: 11.5, lineHeight: 1.5, color: '#fbbf24' }
const plainButton: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 5, padding: '6px 10px', borderRadius: 8, border: '1px solid var(--color-line-strong)', background: 'transparent', color: 'var(--color-muted)', fontFamily: 'var(--font-sans)', fontSize: 12.5, fontWeight: 600, textDecoration: 'none', cursor: 'pointer' }
const primary: React.CSSProperties = { ...plainButton, borderColor: 'var(--color-accent)', background: 'var(--color-accent)', color: 'var(--color-accent-foreground)' }
