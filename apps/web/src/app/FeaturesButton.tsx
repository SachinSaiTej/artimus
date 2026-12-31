/** Bottom left of the projects page, above the account. */
import { useEffect, useRef, useState } from 'react'
import { GraduationCap, X } from 'lucide-react'
import { AccountButton } from '../account/AccountButton'
import { useAccount } from '../account/account-context'
import { markHintSeen, readLearning } from '../persistence/learning'
import { toFeatures } from './router'

export function FeaturesButton() {
  const { ready } = useAccount()
  const [hint, setHint] = useState(false)
  const decided = useRef(false)
  useEffect(() => {
    // The account may know that the hint was seen on another computer.
    if (!ready || decided.current) return
    decided.current = true
    setHint(!readLearning().hintSeen)
    // Once shown it counts as seen, so a refresh does not bring it back.
    markHintSeen()
  }, [ready])
  return (
    <div style={{ padding: 10, borderTop: '1px solid var(--color-line)' }}>
      {hint && (
        <div role="note" data-testid="features-hint" style={{ position: 'relative', marginBottom: 10, padding: '10px 30px 10px 12px', borderRadius: 10, border: '1px solid var(--color-accent)', background: 'var(--color-accent-muted)', fontSize: 12.5, lineHeight: 1.5 }}>
          <strong style={{ display: 'block' }}>New here?</strong>
          See what Artimus can do, with a live example for each feature.
          <button type="button" aria-label="Close the hint" onClick={() => setHint(false)} style={{ position: 'absolute', top: 7, right: 7, display: 'grid', padding: 3, border: 0, background: 'transparent', color: 'var(--color-muted)', cursor: 'pointer' }}><X size={13} /></button>
        </div>
      )}
      <a href={toFeatures()} style={{ display: 'flex', alignItems: 'center', gap: 9, padding: '8px 9px', borderRadius: 8, color: 'var(--color-foreground)', fontSize: 13, fontWeight: 600, textDecoration: 'none' }} className="dash-row">
        <GraduationCap size={16} color="var(--color-accent)" /> Features
      </a>
      <AccountButton />
    </div>
  )
}
