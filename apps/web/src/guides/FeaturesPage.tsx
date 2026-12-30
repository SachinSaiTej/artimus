/** Everything Artimus can do, each with a live example in a tab of its own. */
import { useEffect, useState } from 'react'
import { ChevronLeft, CircleCheck, ExternalLink } from 'lucide-react'
import { toLearn } from '../app/router'
import { onLearningChange, readLearning } from '../persistence/learning'
import { FEATURES, GUIDES, isGuide } from './catalog'

export function FeaturesPage({ onBack }: { onBack: () => void }) {
  const [done, setDone] = useState(() => new Set(readLearning().done))
  // Examples run in other tabs, and tick themselves off here.
  useEffect(() => onLearningChange(() => setDone(new Set(readLearning().done))), [])
  const finished = GUIDES.filter((g) => done.has(g.id)).length

  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', background: 'var(--color-background)', color: 'var(--color-foreground)', fontFamily: 'var(--font-sans)' }}>
      <header style={{ display: 'flex', alignItems: 'center', gap: 12, height: 52, flexShrink: 0, padding: '0 14px', borderBottom: '1px solid var(--color-line)' }}>
        <button type="button" onClick={onBack} style={{ ...button, color: 'var(--color-muted)' }}><ChevronLeft size={15} /> Projects</button>
        <h1 style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>Features</h1>
      </header>
      <main style={{ flex: 1, overflowY: 'auto', padding: '28px 24px 60px' }}>
        <div style={{ maxWidth: 1080, margin: '0 auto' }}>
          <h2 style={{ margin: 0, fontSize: 22, fontWeight: 700 }}>What Artimus can do</h2>
          <p style={{ margin: '6px 0 14px', maxWidth: 640, fontSize: 13.5, lineHeight: 1.6, color: 'var(--color-muted)' }}>
            A live example opens in a new tab and takes you through one feature, step by step, on a practice copy. Your projects are never touched.
          </p>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 30 }}>
            <div role="progressbar" aria-label="Examples finished" aria-valuemin={0} aria-valuemax={GUIDES.length} aria-valuenow={finished} style={{ width: 220, height: 5, borderRadius: 3, background: 'var(--color-line)' }}>
              <div style={{ width: `${(finished / GUIDES.length) * 100}%`, height: '100%', borderRadius: 3, background: '#34d399', transition: 'width .3s ease' }} />
            </div>
            <span data-testid="features-progress" style={{ fontSize: 12.5, color: 'var(--color-muted)' }}>{finished} of {GUIDES.length} done</span>
          </div>
          {FEATURES.map((group) => (
            <section key={group.title} aria-label={group.title} style={{ marginBottom: 30 }}>
              <h3 style={{ margin: '0 0 10px', fontSize: 13, fontWeight: 650, color: 'var(--color-muted)' }}>{group.title}</h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 12 }}>
                {group.features.map((f) => (
                  <article key={f.id} data-testid={`feature-${f.id}`} style={{ display: 'flex', flexDirection: 'column', padding: 16, borderRadius: 12, border: '1px solid var(--color-line)', background: 'var(--color-surface)' }}>
                    <h4 style={{ display: 'flex', alignItems: 'center', gap: 7, margin: 0, fontSize: 14, fontWeight: 650 }}>
                      {f.title}
                      {done.has(f.id) && <CircleCheck size={15} color="#34d399" aria-label="Done" />}
                    </h4>
                    <p style={{ flex: 1, margin: '6px 0 14px', fontSize: 12.5, lineHeight: 1.55, color: 'var(--color-muted)' }}>{f.summary}</p>
                    {isGuide(f) ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <a href={toLearn(f.id)} target="_blank" rel="noopener" aria-label={`Live example: ${f.title}`} style={button}>Live example <ExternalLink size={13} /></a>
                        <span style={{ fontSize: 11.5, color: 'var(--color-subtle)' }}>{f.steps.length} steps</span>
                      </div>
                    ) : (
                      <p style={{ margin: 0, padding: '10px 12px', borderRadius: 8, background: 'var(--color-background)', fontSize: 12, lineHeight: 1.55, color: 'var(--color-foreground)' }}>{f.how}</p>
                    )}
                  </article>
                ))}
              </div>
            </section>
          ))}
        </div>
      </main>
    </div>
  )
}

const button: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 11px', borderRadius: 8, border: '1px solid var(--color-line-strong)', background: 'transparent', color: 'var(--color-foreground)', fontFamily: 'var(--font-sans)', fontSize: 12.5, fontWeight: 600, textDecoration: 'none', cursor: 'pointer' }
