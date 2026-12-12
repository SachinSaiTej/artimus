/** M3 visual editor entry. Reachable at /editor.html in dev. */
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../index.css'
import { EditorApp } from './EditorApp'

const el = document.getElementById('editor-root')
if (!el) throw new Error('#editor-root not found')
createRoot(el).render(
  <StrictMode>
    <EditorApp />
  </StrictMode>,
)
