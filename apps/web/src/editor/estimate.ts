/** Back-of-the-envelope numbers: from users to requests, storage, and servers. Pure. */
export interface EstimateInput {
  dailyUsers: number
  requestsPerUser: number
  /** The busiest moment compared to the average. */
  peakFactor: number
  readPercent: number
  /** Stored by one write. */
  writeKb: number
  /** Sent back for one request. */
  responseKb: number
  keepYears: number
  copies: number
  /** What one server handles. */
  serverRps: number
}

export const DEFAULT_ESTIMATE: EstimateInput = {
  dailyUsers: 1_000_000,
  requestsPerUser: 20,
  peakFactor: 3,
  readPercent: 90,
  writeKb: 1,
  responseKb: 10,
  keepYears: 5,
  copies: 3,
  serverRps: 1000,
}

export interface EstimateLine {
  key: string
  label: string
  value: string
  /** The sum with the numbers filled in. */
  how: string
}

export interface Estimate {
  averageRps: number
  peakRps: number
  lines: EstimateLine[]
}

const SECONDS_PER_DAY = 86_400
const DAYS_PER_YEAR = 365
/** Decimal, as disks and networks are sold. */
const KB = 1000

export function estimate(input: EstimateInput): Estimate {
  const perDay = input.dailyUsers * input.requestsPerUser
  const averageRps = perDay / SECONDS_PER_DAY
  const peakRps = averageRps * input.peakFactor
  const writeShare = 1 - input.readPercent / 100
  const bytesPerDay = perDay * writeShare * input.writeKb * KB
  const stored = bytesPerDay * DAYS_PER_YEAR * input.keepYears * input.copies
  const servers = input.serverRps > 0 ? Math.ceil(peakRps / input.serverRps) : null
  const n = compact
  return {
    averageRps,
    peakRps,
    lines: [
      { key: 'average', label: 'Average requests', value: `${n(averageRps)} / s`, how: `${n(input.dailyUsers)} users × ${n(input.requestsPerUser)} ÷ 86,400 s` },
      { key: 'peak', label: 'Peak requests', value: `${n(peakRps)} / s`, how: `${n(averageRps)} × ${n(input.peakFactor)}` },
      { key: 'reads', label: 'Peak reads', value: `${n(peakRps * (1 - writeShare))} / s`, how: `${n(peakRps)} × ${n(input.readPercent)}%` },
      { key: 'writes', label: 'Peak writes', value: `${n(peakRps * writeShare)} / s`, how: `${n(peakRps)} × ${n(100 - input.readPercent)}%` },
      { key: 'daily', label: 'New data per day', value: bytes(bytesPerDay), how: `${n(perDay * writeShare)} writes × ${n(input.writeKb)} KB` },
      { key: 'stored', label: 'Data to store', value: bytes(stored), how: `${bytes(bytesPerDay)} × 365 days × ${n(input.keepYears)} years × ${n(input.copies)} copies` },
      { key: 'bandwidth', label: 'Peak outgoing traffic', value: `${bytes(peakRps * input.responseKb * KB)} / s`, how: `${n(peakRps)} × ${n(input.responseKb)} KB` },
      { key: 'servers', label: 'Servers at peak', value: servers === null ? '–' : servers.toLocaleString('en-US'), how: `${n(peakRps)} ÷ ${n(input.serverRps)} per server, none spare` },
    ],
  }
}

/** Three figures are plenty for an estimate: `1.16 K`, `23.1`, `0.4`. */
export function compact(value: number): string {
  return scaled(value, 1000, ['', ' K', ' M', ' B', ' T'])
}

export function bytes(value: number): string {
  return scaled(value, 1000, [' B', ' KB', ' MB', ' GB', ' TB', ' PB', ' EB'])
}

function scaled(value: number, step: number, units: string[]): string {
  let unit = 0
  let amount = Number(value.toPrecision(3))
  while (amount >= step && unit < units.length - 1) {
    amount = Number((amount / step).toPrecision(3))
    unit += 1
  }
  return `${amount.toLocaleString('en-US', { maximumFractionDigits: 6 })}${units[unit]}`
}
