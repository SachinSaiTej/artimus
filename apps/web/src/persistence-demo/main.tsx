/** M2 minimal test UI entry. Reachable at /persistence.html in dev. */
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../index.css'
import { PersistenceDemo } from './PersistenceDemo'

const el = document.getElementById('persistence-root')
if (!el) throw new Error('#persistence-root not found')
createRoot(el).render(
  <StrictMode>
    <PersistenceDemo />
  </StrictMode>,
)
