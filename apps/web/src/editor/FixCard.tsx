/** "How do I fix this?": changes that were tried in the simulator and helped, with what they cost. */
import { useEffect, useRef, useState } from 'react'
import { Wrench } from 'lucide-react'
import type { Fix, FixOutcome } from '@artimus/simulation-engine'
import { smallBtn } from './panel-styles'
import type { FixSearch, FixSearchRun } from './try-fixes'

const percent = (share: number) => `${Math.round(share * 1000) / 10}%`
const latency = (ms: number | null) => (ms === null ? 'keeps growing' : `${Math.round(ms).toLocaleString('en-US')} ms`)
const usd = (value: number) => `$${Math.round(value).toLocaleString('en-US')}`

/** Give it a `key` that changes with the result it is about. */
export function FixCard({ onFind, onApply, latencyLabel }: { onFind: () => FixSearchRun | null; onApply?: (fix: Fix) => void; latencyLabel: string }) {
  const [state, setState] = useState<{ kind: 'idle' } | { kind: 'busy' } | { kind: 'done'; search: FixSearch } | { kind: 'failed'; reason: string }>({ kind: 'idle' })
  const runRef = useRef<FixSearchRun | null>(null)
  useEffect(() => () => runRef.current?.cancel(), [])

  const find = () => {
    const run = onFind()
    if (!run) return
    runRef.current = run
    setState({ kind: 'busy' })
    run.promise.then(
      (search) => runRef.current === run && setState({ kind: 'done', search }),
      (error: Error) => runRef.current === run && error.message !== 'cancelled' && setState({ kind: 'failed', reason: error.message }),
    )
  }

  if (state.kind !== 'done') {
    return (
      <div data-testid="fixes" style={{ margin: '14px 0' }}>
        <button type="button" onClick={find} disabled={state.kind === 'busy'} style={{ ...smallBtn, width: '100%', padding: '9px 10px', borderColor: 'var(--color-accent)', color: 'var(--color-accent)', opacity: state.kind === 'busy' ? 0.7 : 1 }}>
          <Wrench size={14} /> {state.kind === 'busy' ? 'Trying fixes…' : 'How do I fix this?'}
        </button>
        {state.kind === 'failed' && <div role="alert" style={{ marginTop: 6, fontSize: 11.5, color: '#f87171' }}>Trying fixes failed: {state.reason}</div>}
      </div>
    )
  }

  const { before, best, tried } = state.search
  return (
    <section data-testid="fixes" aria-label="Suggested fixes" style={{ margin: '14px 0' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12.5, fontWeight: 600, marginBottom: 4 }}>
        <Wrench size={13} color="var(--color-accent)" /> {best.length > 0 ? 'What helps' : 'Nothing found that helps'}
      </div>
      <p style={{ margin: '0 0 8px', fontSize: 11.5, lineHeight: 1.5, color: 'var(--color-subtle)' }}>
        {tried === 0
          ? 'None of the built-in fixes fits this design.'
          : best.length === 0
            ? `Tried ${tried} ${tried === 1 ? 'change' : 'changes'} in the simulator. None made a clear difference on its own.`
            : `Tried ${tried} ${tried === 1 ? 'change' : 'changes'} in the simulator with the same traffic and failures.`}
      </p>
      {best.map(({ fix, outcome }) => (
        <article key={fix.id} data-testid="fix" style={{ padding: 10, marginBottom: 8, borderRadius: 9, border: '1px solid var(--color-line)', background: 'var(--color-surface)' }}>
          <h4 style={{ margin: 0, fontSize: 12.5, fontWeight: 600, lineHeight: 1.4 }}>{fix.title}</h4>
          <p style={{ margin: '4px 0 8px', fontSize: 11.5, lineHeight: 1.5, color: 'var(--color-muted)' }}>{fix.why}</p>
          <Comparison before={before} after={outcome} latencyLabel={latencyLabel} />
          {onApply && (
            <button type="button" onClick={() => onApply(fix)} style={{ ...smallBtn, marginTop: 8 }} title="You can undo it">
              Apply
            </button>
          )}
        </article>
      ))}
    </section>
  )
}

function Comparison({ before, after, latencyLabel }: { before: FixOutcome; after: FixOutcome; latencyLabel: string }) {
  const rows = [
    ['Answered', percent(before.served), percent(after.served)],
    [latencyLabel, latency(before.latencyMs), latency(after.latencyMs)],
    ['Cost / month', usd(before.monthlyUsd), usd(after.monthlyUsd)],
  ]
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11.5 }}>
      <thead>
        <tr style={{ color: 'var(--color-subtle)', textAlign: 'right' }}>
          <th />
          <th style={{ fontWeight: 400 }}>Now</th>
          <th style={{ fontWeight: 400 }}>With it</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([label, now, then]) => (
          <tr key={label}>
            <th scope="row" style={{ fontWeight: 400, textAlign: 'left', color: 'var(--color-muted)', padding: '2px 0' }}>{label}</th>
            <td style={{ textAlign: 'right', color: 'var(--color-muted)' }}>{now}</td>
            <td style={{ textAlign: 'right', fontWeight: 600 }}>{then}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
