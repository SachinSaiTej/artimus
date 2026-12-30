/** Inspector sections: which product a component is, and its standby copy in another region. */
import { useState } from 'react'
import { placements, placesOf, productOf, productsFor, regionOf, technologies, type AalComponent, type AalDocument, type StandbyConfig } from '@artimus/aal-spec'
import { STANDBY_DEFAULTS } from '@artimus/simulation-engine'
import { panelNote, textButton } from '../project/panel-styles'
import { CheckField, NumberField, SectionLabel, SelectField } from './fields'
import { cloudNote } from './technology'

export function ProductField({ doc, component, onChange, readOnly }: { doc: AalDocument; component: AalComponent; onChange: (product: string | null) => void; readOnly: boolean }) {
  const [choosing, setChoosing] = useState(false)
  const products = productsFor(component.type)
  const technology = technologies(doc).get(component.id)
  if (!technology || (products.length === 0 && !technology.product)) return null
  const { product, services } = technology
  const recognised = productOf({ type: component.type, metadata: component.metadata })
  const note = cloudNote(technology)
  const options = [{ id: null, name: recognised ? `As in the code: ${recognised.name}` : 'Not decided', when: '' }, ...products]
  return (
    <div data-testid="product" style={{ margin: '4px 0 14px' }}>
      <SectionLabel>Product</SectionLabel>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, marginTop: 6 }}>
        <span style={{ fontSize: 13, fontWeight: 600, overflowWrap: 'anywhere' }}>{product?.name ?? 'Not decided'}</span>
        {!readOnly && products.length > 0 && (
          <button type="button" aria-expanded={choosing} onClick={() => setChoosing(!choosing)} style={textButton}>
            {choosing ? 'Close' : product ? 'Change' : 'Choose'}
          </button>
        )}
      </div>
      {!choosing && product?.def && <p style={panelNote}>{product.def.when}</p>}
      {services.length > 0 && !services.every((s) => s.name === product?.name) && <p style={{ ...panelNote, color: 'var(--color-muted)' }}>Runs as {services.map((s) => s.name).join(' and ')}.</p>}
      {product?.source === 'recognised' && <p style={panelNote}>Found in the code this design was imported from.</p>}
      {note && <p style={{ ...panelNote, color: '#fbbf24' }}>{note}</p>}
      {choosing && (
        <div role="radiogroup" aria-label="Product" style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
          {options.map((option) => {
            const checked = (component.product ?? null) === option.id
            return (
              <label key={option.id ?? ''} style={{ display: 'flex', gap: 8, padding: '7px 8px', borderRadius: 7, border: `1px solid ${checked ? 'var(--color-accent)' : 'var(--color-line)'}`, background: 'var(--color-surface)', cursor: 'pointer' }}>
                <input
                  type="radio"
                  name={`product-${component.id}`}
                  aria-label={option.name}
                  checked={checked}
                  onChange={() => onChange(option.id)}
                  style={{ marginTop: 2, accentColor: 'var(--color-accent)' }}
                />
                <span style={{ minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 12.5, fontWeight: 600 }}>{option.name}</span>
                  {option.when && <span style={{ ...panelNote, display: 'block', fontSize: 11.5 }}>{option.when}</span>}
                </span>
              </label>
            )
          })}
          <p style={{ ...panelNote, fontSize: 11.5 }}>This changes the name and the logo. Capacity, speed, and price stay as you set them.</p>
        </div>
      )}
    </div>
  )
}

/** Shown when the design has another region that this component could switch to. */
export function StandbyFields({ doc, component, onChange }: { doc: AalDocument; component: AalComponent; onChange: (standby: StandbyConfig | null) => void }) {
  const { standby } = component.config
  const places = placesOf(doc)
  const own = new Set((placements(doc).get(component.id) ?? []).map((p) => regionOf(p, places)))
  const others = places.filter((p) => p.kind === 'region' && !own.has(p.id))
  if (!standby && (own.size === 0 || others.length === 0)) return null
  const set = (patch: Partial<StandbyConfig>) => {
    const next = Object.fromEntries(Object.entries({ ...standby, ...patch }).filter(([, v]) => v !== undefined))
    onChange(next as StandbyConfig)
  }
  return (
    <div data-testid="standby">
      <CheckField label="Standby copy in another region" checked={standby !== undefined} onChange={(on) => onChange(on ? { regionId: others[0]!.id } : null)} />
      {standby && (
        <div style={{ paddingLeft: 12, marginBottom: 11, borderLeft: '2px solid var(--color-line)' }}>
          <SelectField
            label="Standby region"
            value={standby.regionId}
            options={[...(others.some((r) => r.id === standby.regionId) ? [] : [standby.regionId]), ...others.map((r) => r.id)]}
            labels={Object.fromEntries(places.map((p) => [p.id, p.name]))}
            onChange={(regionId) => set({ regionId })}
          />
          <NumberField label="Switching takes (s)" value={standby.switchSeconds} placeholder={String(STANDBY_DEFAULTS.switchSeconds)} onCommit={(v) => set({ switchSeconds: v })} />
          <NumberField label="Its data is behind by (s)" value={standby.lagSeconds} placeholder={String(STANDBY_DEFAULTS.lagSeconds)} onCommit={(v) => set({ lagSeconds: v })} />
          <p style={{ margin: 0, fontSize: 11.5, lineHeight: 1.5, color: 'var(--color-subtle)' }}>It takes over when no copy is left at home. It costs as much again as what runs all the time.</p>
        </div>
      )}
    </div>
  )
}
