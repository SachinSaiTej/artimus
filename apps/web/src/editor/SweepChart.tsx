/**
 * Tiny inline-SVG chart of throughput vs arrival rate (the load sweep). Marks the
 * saturation knee and the current workload rate. No chart dependency — the data
 * comes from `computeLoadSweep`.
 */
import type { LoadSweep } from './sweep'

const W = 288
const H = 120
const PAD_L = 8
const PAD_R = 8
const PAD_T = 10
const PAD_B = 18

function round(n: number): number {
  return Math.round(n * 10) / 10
}

export function SweepChart({ sweep, currentRate }: { sweep: LoadSweep; currentRate: number }) {
  const points = sweep.points
  if (points.length < 2) return null

  const maxRate = points[points.length - 1]!.rate || 1
  const maxThroughput = Math.max(1, ...points.map((p) => p.throughputRps))

  const plotW = W - PAD_L - PAD_R
  const plotH = H - PAD_T - PAD_B
  const x = (rate: number) => PAD_L + (rate / maxRate) * plotW
  const y = (tp: number) => PAD_T + plotH - (tp / maxThroughput) * plotH

  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${round(x(p.rate))},${round(y(p.throughputRps))}`).join(' ')
  const satX = sweep.saturationRate !== null ? x(Math.min(sweep.saturationRate, maxRate)) : null
  const curX = x(Math.min(currentRate, maxRate))

  return (
    <div>
      <div style={{ fontSize: 11.5, color: 'var(--color-muted)', marginBottom: 6 }}>
        Throughput vs arrival rate
      </div>
      <svg width={W} height={H} style={{ display: 'block' }}>
        {/* axes baseline */}
        <line x1={PAD_L} y1={PAD_T + plotH} x2={W - PAD_R} y2={PAD_T + plotH} stroke="var(--color-line)" />
        {/* saturation marker */}
        {satX !== null && (
          <line x1={satX} y1={PAD_T} x2={satX} y2={PAD_T + plotH} stroke="#fbbf24" strokeDasharray="3 3" />
        )}
        {/* current rate marker */}
        <line x1={curX} y1={PAD_T} x2={curX} y2={PAD_T + plotH} stroke="var(--color-accent)" strokeDasharray="2 2" />
        {/* throughput line */}
        <path d={path} fill="none" stroke="#34d399" strokeWidth={1.75} />
        {/* x-axis labels */}
        <text x={PAD_L} y={H - 5} fontSize={9} fill="var(--color-subtle)">0</text>
        <text x={W - PAD_R} y={H - 5} fontSize={9} fill="var(--color-subtle)" textAnchor="end">
          {Math.round(maxRate)} rps
        </text>
      </svg>
      <div style={{ display: 'flex', gap: 12, fontSize: 10.5, color: 'var(--color-subtle)' }}>
        <Legend color="#34d399" label="throughput" />
        {sweep.saturationRate !== null && (
          <Legend color="#fbbf24" label={`saturates ≈ ${Math.round(sweep.saturationRate)} rps`} />
        )}
        <Legend color="var(--color-accent)" label="current" />
      </div>
    </div>
  )
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
      <span style={{ width: 10, height: 2, background: color, display: 'inline-block' }} />
      {label}
    </span>
  )
}
