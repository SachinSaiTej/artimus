/**
 * Inline-SVG line chart over simulated time (no chart dependency). Supports several
 * series on one y-scale, shaded windows (warm-up, fault windows), and gaps (null).
 */
export interface Series {
  label: string
  color: string
  values: (number | null)[]
  dashed?: boolean
}

export interface ShadedWindow {
  fromSeconds: number
  toSeconds: number
  color: string
  label: string
}

const W = 288
const H = 110
const PAD_L = 8
const PAD_R = 8
const PAD_T = 8
const PAD_B = 16

function round(n: number): number {
  return Math.round(n * 10) / 10
}

export function TimeSeriesChart({
  title,
  series,
  bucketSeconds,
  totalSeconds,
  unit,
  windows = [],
  testId,
}: {
  title: string
  series: Series[]
  bucketSeconds: number
  totalSeconds: number
  unit: string
  windows?: ShadedWindow[]
  testId?: string
}) {
  const all = series.flatMap((s) => s.values.filter((v): v is number => v !== null && Number.isFinite(v)))
  const maxY = Math.max(1e-9, ...all)
  const plotW = W - PAD_L - PAD_R
  const plotH = H - PAD_T - PAD_B
  const x = (seconds: number) => PAD_L + (Math.min(seconds, totalSeconds) / Math.max(totalSeconds, 1e-9)) * plotW
  const y = (v: number) => PAD_T + plotH - (v / maxY) * plotH

  const pathFor = (values: (number | null)[]) => {
    let d = ''
    let pen = false
    values.forEach((v, i) => {
      if (v === null || !Number.isFinite(v)) {
        pen = false
        return
      }
      const px = round(x(i * bucketSeconds + bucketSeconds / 2))
      d += `${pen ? 'L' : 'M'}${px},${round(y(v))} `
      pen = true
    })
    return d.trim()
  }

  return (
    <div data-testid={testId} style={{ marginTop: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: 'var(--color-muted)', marginBottom: 4 }}>
        <span>{title}</span>
        <span style={{ color: 'var(--color-subtle)' }}>
          max {maxY >= 100 ? Math.round(maxY) : round(maxY)}
          {unit}
        </span>
      </div>
      <svg width={W} height={H} style={{ display: 'block' }} role="img" aria-label={title}>
        {windows.map((w) => (
          <rect
            key={`${w.label}-${w.fromSeconds}`}
            x={x(w.fromSeconds)}
            y={PAD_T}
            width={Math.max(1, x(w.toSeconds) - x(w.fromSeconds))}
            height={plotH}
            fill={w.color}
          >
            <title>{w.label}</title>
          </rect>
        ))}
        <line x1={PAD_L} y1={PAD_T + plotH} x2={W - PAD_R} y2={PAD_T + plotH} stroke="var(--color-line)" />
        {series.map((s) => (
          <path
            key={s.label}
            d={pathFor(s.values)}
            fill="none"
            stroke={s.color}
            strokeWidth={1.6}
            strokeDasharray={s.dashed ? '3 2' : undefined}
          />
        ))}
        <text x={PAD_L} y={H - 4} fontSize={9} fill="var(--color-subtle)">0s</text>
        <text x={W - PAD_R} y={H - 4} fontSize={9} fill="var(--color-subtle)" textAnchor="end">
          {round(totalSeconds)}s
        </text>
      </svg>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, fontSize: 10.5, color: 'var(--color-subtle)' }}>
        {series.map((s) => (
          <span key={s.label} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <span style={{ width: 10, height: 2, background: s.color, display: 'inline-block' }} />
            {s.label}
          </span>
        ))}
        {windows.slice(0, 3).map((w) => (
          <span key={`l-${w.label}-${w.fromSeconds}`} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <span style={{ width: 10, height: 8, background: w.color, display: 'inline-block' }} />
            {w.label}
          </span>
        ))}
      </div>
    </div>
  )
}
