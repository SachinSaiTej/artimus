/** SPIKE-ONLY entry. Reachable at /spike.html in dev. Delete with src/spike/. */
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../index.css'
import { SpikeApp } from './SpikeApp'

const el = document.getElementById('spike-root')
if (!el) throw new Error('#spike-root not found')
createRoot(el).render(
  <StrictMode>
    <SpikeApp />
  </StrictMode>,
)
