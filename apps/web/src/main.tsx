/** Artimus application entry. Mounts the product shell (Dashboard + Editor). */
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { AccountProvider } from './account/AccountProvider'
import { AppShell } from './app/AppShell'

const rootElement = document.getElementById('root')
if (!rootElement) throw new Error('Root element #root not found')

createRoot(rootElement).render(
  <StrictMode>
    <AccountProvider>
      <AppShell />
    </AccountProvider>
  </StrictMode>,
)
