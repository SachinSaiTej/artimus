import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { setupRenderer } from '@/renderer'
import { useArchitectureStore } from '@/store'
import sampleArchitecture from './assets/sample-architecture.json'

// Composition root: wire the renderer's shape registry, then load the initial
// architecture through the same parse path any future source (AI, DB, API)
// would use. Phase 2 only needs to swap this input for a generated model.
setupRenderer()
useArchitectureStore.getState().loadArchitecture(sampleArchitecture)

// Live-reload the Architecture JSON in place: on save, re-parse and load it into
// the store. That bumps `revision`, so the canvas adapter re-syncs the whole
// model WITHOUT a full page reload — camera and app state are preserved. This is
// the "edit the architecture file → see it immediately" workflow.
if (import.meta.hot) {
  import.meta.hot.accept('./assets/sample-architecture.json', (updated) => {
    const next = (updated as { default?: unknown } | undefined)?.default
    if (next !== undefined) {
      useArchitectureStore.getState().loadArchitecture(next)
    }
  })
}

const rootElement = document.getElementById('root')
if (!rootElement) throw new Error('Root element #root not found')

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
