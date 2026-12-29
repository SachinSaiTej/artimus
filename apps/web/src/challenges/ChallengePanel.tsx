/** The brief, the targets, and the grade of a challenge project. Sits next to the canvas. */
import { useEffect, useRef, useState } from 'react'
import { Check, ChevronLeft, Target, X } from 'lucide-react'
import type { AalDocument } from '@artimus/aal-spec'
import { MAX_HIT_RATE, type ChallengeCheck, type ChallengeGrade } from '@artimus/simulation-engine'
import type { ChallengeInfo } from './challenges'
import { runGrade, type GradeRun } from './grade'

const PASS = '#34d399'
const FAIL = '#f87171'

export function ChallengePanel({
  challenge,
  docVersion,
  getDocument,
  onFocusEntity,
  onOpenSolution,
}: {
  challenge: ChallengeInfo
  /** Changes with every edit: marks a shown grade as outdated. */
  docVersion: number
  getDocument: () => AalDocument | null
  onFocusEntity: (id: string) => void
  /** Absent in a shared, read-only design. */
  onOpenSolution?: () => void
}) {
  const [open, setOpen] = useState(true)
  const [graded, setGraded] = useState<{ grade: ChallengeGrade; docVersion: number } | null>(null)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const runRef = useRef<GradeRun | null>(null)
  useEffect(() => () => runRef.current?.cancel(), [])

  const check = async () => {
    const doc = getDocument()
    if (!doc) return
    setRunning(true)
    setError(null)
    const run = runGrade(doc, challenge)
    runRef.current = run
    try {
      const grade = await run.promise
      setGraded({ grade, docVersion })
    } catch (err) {
      if (runRef.current !== run) return
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setRunning(false)
    }
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} title="Show the challenge" style={collapsedStyle}>
        <Target size={16} color="var(--color-accent)" />
      </button>
    )
  }

  const outdated = graded !== null && graded.docVersion !== docVersion
  return (
    <section aria-label="Challenge" data-testid="challenge" style={panelStyle}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Target size={15} color="var(--color-accent)" />
        <h2 style={{ margin: 0, flex: 1, fontSize: 14, fontWeight: 700 }}>{challenge.title}</h2>
        <button type="button" onClick={() => setOpen(false)} aria-label="Hide the challenge" style={iconButtonStyle}>
          <ChevronLeft size={16} />
        </button>
      </div>
      <p style={{ margin: '10px 0 14px', fontSize: 12.5, lineHeight: 1.55, color: 'var(--color-muted)' }}>{challenge.brief}</p>

      {graded ? (
        <div data-testid="challenge-grade" aria-live="polite" style={{ opacity: outdated || running ? 0.6 : 1 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: graded.grade.passed ? PASS : FAIL }}>
            {graded.grade.passed ? 'Passed' : `Not yet: ${graded.grade.checks.filter((c) => !c.passed).length} to fix`}
          </div>
          {outdated && !running && <div style={{ fontSize: 11.5, color: '#fbbf24', marginTop: 4 }}>The design changed. Check it again.</div>}
          <ul style={listStyle}>
            {graded.grade.checks.map((c) => (
              <CheckRow key={c.id} check={c} onFocusEntity={onFocusEntity} />
            ))}
          </ul>
        </div>
      ) : (
        <Goals challenge={challenge} />
      )}

      {error && <div role="alert" style={{ fontSize: 12, color: FAIL, marginBottom: 8 }}>Could not check the design: {error}</div>}
      <button type="button" onClick={check} disabled={running} style={{ ...primaryStyle, opacity: running ? 0.7 : 1 }}>
        {running ? 'Checking…' : 'Check my design'}
      </button>
      {graded && onOpenSolution && (
        <button type="button" onClick={onOpenSolution} style={linkStyle}>
          Open a sample solution
        </button>
      )}

      <details style={{ marginTop: 14, fontSize: 11.5, color: 'var(--color-muted)' }}>
        <summary style={{ cursor: 'pointer' }}>How it is graded</summary>
        <ul style={{ margin: '6px 0 0', paddingLeft: 16, lineHeight: 1.55 }}>
          <li>Your design is simulated three times and the worst result counts.</li>
          <li>Latency, availability, and prices are fixed. Capacity, replicas, connections, and retries are yours to choose.</li>
          <li>A cache or CDN can answer at most {MAX_HIT_RATE * 100}% of requests. Set the rest with Calls per request on the connection behind it.</li>
          <li>All traffic starts at the first Client.</li>
        </ul>
      </details>
    </section>
  )
}

function Goals({ challenge }: { challenge: ChallengeInfo }) {
  const { targets } = challenge
  const goals = [
    ...challenge.requirements.map((r) => `Has ${r.label}`),
    `Handles ${challenge.requestsPerSecond.toLocaleString('en-US')} requests/s`,
    `p99 latency under ${targets.p99Ms} ms`,
    `At most ${Number((targets.errorRate * 100).toFixed(2))}% errors`,
    `At least ${Number((targets.availability * 100).toFixed(4))}% available`,
    `Under $${targets.monthlyUsd.toLocaleString('en-US')} a month`,
  ]
  return (
    <ul data-testid="challenge-goals" style={listStyle}>
      {goals.map((g) => (
        <li key={g} style={{ padding: '6px 0', borderBottom: '1px solid var(--color-line)' }}>{g}</li>
      ))}
    </ul>
  )
}

function CheckRow({ check, onFocusEntity }: { check: ChallengeCheck; onFocusEntity: (id: string) => void }) {
  const color = check.passed ? PASS : FAIL
  const target = check.entityIds[0]
  return (
    <li data-testid={`check-${check.id}`} data-passed={check.passed} style={{ display: 'flex', gap: 8, padding: '7px 0', borderBottom: '1px solid var(--color-line)' }}>
      <span role="img" aria-label={check.passed ? 'Passed' : 'Failed'} style={{ color, flexShrink: 0, paddingTop: 1 }}>
        {check.passed ? <Check size={14} /> : <X size={14} />}
      </span>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div>{check.label}</div>
        <div style={{ color, fontWeight: 600 }}>{check.actual}</div>
        {check.reason && <div style={{ color: 'var(--color-muted)', lineHeight: 1.45, marginTop: 2 }}>{check.reason}</div>}
        {!check.passed && target && (
          <button type="button" onClick={() => onFocusEntity(target)} style={{ ...linkStyle, width: 'auto', padding: '2px 0' }}>
            Show it
          </button>
        )}
      </div>
    </li>
  )
}

const panelStyle: React.CSSProperties = {
  width: 280,
  flexShrink: 0,
  height: '100%',
  overflowY: 'auto',
  boxSizing: 'border-box',
  padding: 14,
  borderRight: '1px solid var(--color-line)',
  background: 'var(--color-background)',
  color: 'var(--color-foreground)',
  fontFamily: 'var(--font-sans)',
}
const collapsedStyle: React.CSSProperties = {
  width: 36,
  flexShrink: 0,
  height: '100%',
  paddingTop: 14,
  display: 'flex',
  justifyContent: 'center',
  border: 0,
  borderRight: '1px solid var(--color-line)',
  background: 'var(--color-background)',
  cursor: 'pointer',
}
const listStyle: React.CSSProperties = { listStyle: 'none', margin: '6px 0 14px', padding: 0, fontSize: 12 }
const iconButtonStyle: React.CSSProperties = { border: 0, background: 'transparent', color: 'var(--color-muted)', cursor: 'pointer', padding: 2 }
const primaryStyle: React.CSSProperties = {
  width: '100%',
  padding: '9px 14px',
  borderRadius: 8,
  border: '1px solid var(--color-line)',
  background: 'var(--color-accent)',
  color: 'var(--color-accent-foreground)',
  fontFamily: 'var(--font-sans)',
  fontSize: 13,
  fontWeight: 600,
  cursor: 'pointer',
}
const linkStyle: React.CSSProperties = {
  width: '100%',
  padding: '9px 0 0',
  border: 0,
  background: 'transparent',
  color: 'var(--color-accent)',
  fontFamily: 'var(--font-sans)',
  fontSize: 12,
  cursor: 'pointer',
}
