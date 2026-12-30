/** After losing a zone or region: how long the design is down, and which data is lost. */
import type { Recovery } from '@artimus/simulation-engine'
import { panelNote, rowButton } from '../project/panel-styles'
import { SectionLabel } from './fields'

const seconds = (value: number) => (value < 120 ? `${Number(value.toFixed(1))} s` : `${Number((value / 60).toFixed(1))} min`)

function headline(recoveries: Recovery[], criticalIds: ReadonlySet<string>): { text: string; color: string } {
  const critical = recoveries.filter((r) => criticalIds.has(r.componentId))
  if (critical.length === 0) return { text: 'Requests are still answered, but these parts are affected.', color: '#fbbf24' }
  if (critical.some((r) => !r.standby)) return { text: 'Requests fail until it is back.', color: '#f87171' }
  const longest = Math.max(...critical.map((r) => r.standby!.switchSeconds))
  return longest === 0 ? { text: 'No downtime: the standby copies take over at once.', color: '#34d399' } : { text: `Down for about ${seconds(longest)}, while it switches to the standby copies.`, color: '#fbbf24' }
}

function outcome({ standby, lostDataSeconds }: Recovery): string {
  if (!standby) return 'No standby copy: down until it is back.'
  const back = `Works again in ${standby.regionName} after ${seconds(standby.switchSeconds)}.`
  if (lostDataSeconds === null) return back
  return `${back} ${lostDataSeconds === 0 ? 'No data is lost.' : `What was written in the last ${seconds(lostDataSeconds)} is lost.`}`
}

export function RecoveryCard({ recoveries, criticalIds, stochastic, onFocusEntity }: { recoveries: Recovery[]; criticalIds: readonly string[]; stochastic: boolean; onFocusEntity: (id: string) => void }) {
  if (recoveries.length === 0) return null
  const { text, color } = headline(recoveries, new Set(criticalIds))
  return (
    <div data-testid="recovery" style={{ padding: 14, borderBottom: '1px solid var(--color-line)' }}>
      <SectionLabel>Disaster recovery</SectionLabel>
      <p style={{ margin: '8px 0', fontSize: 12.5, fontWeight: 600, lineHeight: 1.45, color }}>{text}</p>
      {recoveries.map((r) => (
        <button key={r.componentId} type="button" onClick={() => onFocusEntity(r.componentId)} style={{ ...rowButton, padding: '5px 0' }}>
          <span style={{ display: 'block', fontWeight: 600 }}>{r.name}</span>
          <span style={{ display: 'block', fontSize: 11.5, color: 'var(--color-muted)' }}>{outcome(r)}</span>
        </button>
      ))}
      {recoveries.some((r) => r.standby) && (
        <p style={{ ...panelNote, fontSize: 11.5, marginTop: 6 }}>
          {stochastic ? 'The run shows the time without answers, if it lasts longer than the switch.' : 'The numbers below are for after the switch. Stochastic mode shows the switch itself.'}
        </p>
      )}
    </div>
  )
}
