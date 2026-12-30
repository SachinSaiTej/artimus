/** Estimated monthly cost of the design at the simulated rate, with what each part is priced as. */
import { AVERAGE_TO_PEAK, PRICES_CHECKED, type ComponentCost, type CostReport } from '@artimus/simulation-engine'

const usd = (value: number) =>
  value > 0 && value < 1 ? '<$1' : `$${Math.round(value).toLocaleString('en-US')}`

const millions = (value: number) =>
  value < 1 ? '<1 million' : `${Math.round(value).toLocaleString('en-US')} million`

function basisOf(cost: ComponentCost): string {
  if (cost.basis === 'entered') return 'Price you entered'
  if (cost.basis === 'unpriced') return 'No built-in price. Enter one in its settings'
  const parts = [
    cost.instances === undefined ? null : `${cost.instances} × ${usd(cost.price?.perInstance ?? 0)}${cost.standby ? ' + the same for the standby copy' : ''}`,
    cost.millionRequestsPerMonth === undefined ? null : `${millions(cost.millionRequestsPerMonth)} requests`,
  ]
  return parts.filter(Boolean).join(' + ')
}

/** `otherClouds`: where the design runs besides AWS. */
export function CostCard({ report, otherClouds, onFocusEntity }: { report: CostReport; otherClouds: string[]; onFocusEntity: (id: string) => void }) {
  const unpriced = report.unpricedIds.length
  return (
    <div data-testid="cost" style={{ marginTop: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', padding: '6px 0', fontSize: 13 }}>
        <span style={{ color: 'var(--color-muted)' }}>Estimated cost</span>
        <span data-testid="cost-total" style={{ fontWeight: 600 }}>{usd(report.monthlyUsd)} / month</span>
      </div>
      {otherClouds.length > 0 && <div style={{ fontSize: 11.5, color: '#fbbf24', marginBottom: 4 }}>These are AWS prices. What {otherClouds.join(' and ')} would charge is not known here.</div>}
      {unpriced > 0 && (
        <div style={{ fontSize: 11.5, color: '#fbbf24', marginBottom: 4 }}>
          {unpriced === 1 ? '1 component has no price and is' : `${unpriced} components have no price and are`} not in the total.
        </div>
      )}
      <details style={{ fontSize: 11.5, color: 'var(--color-muted)' }}>
        <summary style={{ cursor: 'pointer' }}>Cost per component</summary>
        {report.components.map((c) => (
          <button key={c.componentId} type="button" onClick={() => onFocusEntity(c.componentId)} style={rowStyle}>
            <span style={{ minWidth: 0 }}>
              <span style={{ display: 'block', color: 'var(--color-foreground)', overflowWrap: 'anywhere' }}>{c.name}</span>
              <span style={{ display: 'block', fontSize: 10.5, color: 'var(--color-subtle)' }}>{basisOf(c)}</span>
              {c.price && <span style={{ display: 'block', fontSize: 10.5, color: 'var(--color-subtle)' }}>{c.price.product}</span>}
            </span>
            <span style={{ fontWeight: 600, color: 'var(--color-foreground)' }}>{c.monthlyUsd === null ? '—' : usd(c.monthlyUsd)}</span>
          </button>
        ))}
        <ul style={{ margin: '8px 0 0', paddingLeft: 16, lineHeight: 1.5 }}>
          <li>For comparing designs, not for predicting a bill.</li>
          <li>Rounded AWS list prices for US East, checked {PRICES_CHECKED}. They do not change with the product you choose.</li>
          <li>Instances = the larger of replicas, or capacity ÷ what one instance is assumed to handle.</li>
          <li>Request prices treat your rate as the peak and assume the average is {Math.round(AVERAGE_TO_PEAK * 100)}% of it.</li>
          <li>Storage size and data transfer are not included.</li>
        </ul>
      </details>
    </div>
  )
}

const rowStyle: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'baseline',
  gap: 10,
  width: '100%',
  padding: '6px 0',
  border: 'none',
  borderBottom: '1px solid var(--color-line)',
  background: 'transparent',
  fontFamily: 'var(--font-sans)',
  fontSize: 12,
  textAlign: 'left',
  cursor: 'pointer',
}
