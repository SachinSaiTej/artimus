/** SPIKE-ONLY (editor-library evaluation). Delete src/spike/ + canvas-adapter/_spike/ after the decision. */
import { useState } from 'react'
import {
  SPIKE_CATEGORIES,
  SPIKE_DND_MIME,
  SPIKE_PALETTE,
  type SpikeComponent,
  type SpikeSelection,
} from './palette'
import { ReactFlowSpike } from './ReactFlowSpike'
import { TldrawSpikeCanvas } from '@/canvas-adapter/_spike/TldrawSpikeCanvas'

type Engine = 'reactflow' | 'tldraw'

const c = {
  bg: '#0b0e14',
  panel: '#0f131b',
  border: '#1f2633',
  text: '#e5e7eb',
  dim: '#8b93a1',
  accent: '#6366f1',
}

function PaletteTile({ item }: { item: SpikeComponent }) {
  return (
    <div
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData(SPIKE_DND_MIME, JSON.stringify(item))
        e.dataTransfer.effectAllowed = 'move'
      }}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '8px 10px',
        margin: '4px 0',
        borderRadius: 6,
        border: `1px solid ${c.border}`,
        borderLeft: `3px solid ${item.accent}`,
        background: '#141925',
        color: c.text,
        fontSize: 12.5,
        cursor: 'grab',
      }}
      title={`type: ${item.type}`}
    >
      {item.label}
    </div>
  )
}

export function SpikeApp() {
  const [engine, setEngine] = useState<Engine>('reactflow')
  const [sel, setSel] = useState<SpikeSelection | null>(null)

  const switchTo = (e: Engine) => {
    setSel(null)
    setEngine(e)
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        display: 'grid',
        gridTemplateColumns: '240px 1fr 300px',
        gridTemplateRows: '48px 1fr',
        background: c.bg,
        color: c.text,
        fontFamily: 'ui-sans-serif, system-ui, sans-serif',
      }}
    >
      {/* Top bar */}
      <div
        style={{
          gridColumn: '1 / -1',
          display: 'flex',
          alignItems: 'center',
          gap: 16,
          padding: '0 16px',
          borderBottom: `1px solid ${c.border}`,
          background: c.panel,
        }}
      >
        <strong style={{ fontSize: 13, letterSpacing: 0.3 }}>Artimus · Editor-library spike</strong>
        <div style={{ display: 'flex', gap: 4, background: '#141925', borderRadius: 8, padding: 3 }}>
          {(['reactflow', 'tldraw'] as Engine[]).map((e) => (
            <button
              key={e}
              onClick={() => switchTo(e)}
              style={{
                border: 'none',
                borderRadius: 6,
                padding: '5px 12px',
                fontSize: 12.5,
                cursor: 'pointer',
                background: engine === e ? c.accent : 'transparent',
                color: engine === e ? '#fff' : c.dim,
              }}
            >
              {e === 'reactflow' ? 'React Flow' : 'tldraw'}
            </button>
          ))}
        </div>
        <span style={{ fontSize: 12, color: c.dim }}>
          Drag a component onto the canvas · connect two nodes · click to select
        </span>
      </div>

      {/* Palette */}
      <div style={{ borderRight: `1px solid ${c.border}`, background: c.panel, overflow: 'auto', padding: 12 }}>
        <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.6, color: c.dim, marginBottom: 6 }}>
          Component Palette
        </div>
        {SPIKE_CATEGORIES.map((cat) => (
          <div key={cat} style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 11, color: c.dim, margin: '8px 0 2px' }}>{cat}</div>
            {SPIKE_PALETTE.filter((p) => p.category === cat).map((item) => (
              <PaletteTile key={item.type} item={item} />
            ))}
          </div>
        ))}
      </div>

      {/* Canvas */}
      <div style={{ position: 'relative', overflow: 'hidden' }}>
        {engine === 'reactflow' ? (
          <ReactFlowSpike onSelect={setSel} />
        ) : (
          <TldrawSpikeCanvas onSelect={setSel} />
        )}
      </div>

      {/* Inspector */}
      <div style={{ borderLeft: `1px solid ${c.border}`, background: c.panel, padding: 14, overflow: 'auto' }}>
        <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.6, color: c.dim, marginBottom: 10 }}>
          Properties
        </div>
        {sel ? (
          <div style={{ display: 'grid', gap: 10 }}>
            <Field label="Label" value={sel.label} />
            <Field label="Type" value={sel.type} />
            <Field label="ID" value={sel.id} />
            <Field label="Engine" value={sel.engine} />
          </div>
        ) : (
          <div style={{ fontSize: 12.5, color: c.dim, lineHeight: 1.6 }}>
            Nothing selected.
            <br />
            <br />
            <b style={{ color: c.text }}>How to test</b>
            <ol style={{ paddingLeft: 16, marginTop: 6 }}>
              <li>Drag a palette item onto the canvas.</li>
              <li>
                Connect two nodes —
                {engine === 'reactflow'
                  ? ' drag from a node’s right dot to another’s left dot.'
                  : ' pick the arrow tool in the toolbar, drag node → node.'}
              </li>
              <li>Click a node to select it.</li>
            </ol>
          </div>
        )}
      </div>
    </div>
  )
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div style={{ fontSize: 11, color: '#8b93a1', marginBottom: 2 }}>{label}</div>
      <div
        style={{
          fontSize: 12.5,
          background: '#141925',
          border: '1px solid #1f2633',
          borderRadius: 6,
          padding: '6px 8px',
          wordBreak: 'break-all',
        }}
      >
        {value}
      </div>
    </div>
  )
}
