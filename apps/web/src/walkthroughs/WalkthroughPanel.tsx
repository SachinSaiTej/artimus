/** The steps of a walkthrough, next to the canvas. A step ticks itself off when it is done. */
import { useEffect, useState } from 'react'
import { Check, GraduationCap } from 'lucide-react'
import { panelNote, textButton } from '../project/panel-styles'
import type { Walkthrough, WalkState } from './walkthroughs'

export function WalkthroughPanel({ walkthrough, state, onEnd }: { walkthrough: Walkthrough; state: WalkState; onEnd: () => void }) {
  const { steps } = walkthrough
  const [at, setAt] = useState(0)
  const finished = at >= steps.length
  const done = !finished && steps[at]!.done(state)
  // One at a time: a later step may already be true, and is ticked off right after.
  useEffect(() => {
    if (done) setAt((n) => n + 1)
  }, [done, at])

  return (
    <section aria-label="Walkthrough" data-testid="walkthrough" style={{ width: 270, flexShrink: 0, height: '100%', overflowY: 'auto', boxSizing: 'border-box', padding: 14, borderRight: '1px solid var(--color-line)', background: 'var(--color-background)', color: 'var(--color-foreground)', fontFamily: 'var(--font-sans)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <GraduationCap size={16} color="var(--color-accent)" />
        <h2 style={{ margin: 0, fontSize: 14, fontWeight: 700 }}>{walkthrough.title}</h2>
      </div>
      <p role="status" style={{ ...panelNote, margin: '6px 0 12px' }}>{finished ? 'All steps done' : `Step ${at + 1} of ${steps.length}`}</p>
      <ol style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {steps.map((step, i) => {
          const now = i === at
          return (
            <li key={step.title} aria-current={now ? 'step' : undefined} style={{ display: 'flex', gap: 9, marginBottom: 6, padding: '8px 9px', borderRadius: 9, border: `1px solid ${now ? 'var(--color-accent)' : 'transparent'}`, background: now ? 'var(--color-surface)' : 'transparent' }}>
              <span aria-hidden style={{ display: 'grid', placeItems: 'center', flexShrink: 0, width: 18, height: 18, borderRadius: '50%', fontSize: 10.5, fontWeight: 700, background: i < at ? '#34d399' : 'var(--color-surface-hover)', color: i < at ? '#06281c' : 'var(--color-muted)' }}>
                {i < at ? <Check size={12} /> : i + 1}
              </span>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 12.5, fontWeight: 600, color: now || i < at ? 'var(--color-foreground)' : 'var(--color-subtle)' }}>{step.title}</div>
                {now && (
                  <>
                    <p style={{ ...panelNote, margin: '4px 0 6px', color: 'var(--color-muted)' }}>{step.text}</p>
                    <button type="button" onClick={() => setAt(i + 1)} style={{ ...textButton, padding: 0 }}>Skip this step</button>
                  </>
                )}
              </div>
            </li>
          )
        })}
      </ol>
      {finished && <p data-testid="walkthrough-learned" style={{ ...panelNote, margin: '10px 0', color: 'var(--color-foreground)' }}>{walkthrough.learned}</p>}
      <button type="button" onClick={onEnd} title="The design stays; only this panel goes away" style={{ ...textButton, padding: 0, marginTop: 8 }}>{finished ? 'Close the walkthrough' : 'End the walkthrough'}</button>
    </section>
  )
}
