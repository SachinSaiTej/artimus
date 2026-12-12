/**
 * Application root. Owns the single repository instance and routes between the
 * dashboard and the editor. Both views are deep-linkable via the hash router, so
 * a refresh restores the current view (dashboard, or the open architecture).
 */
import { useRef } from 'react'
import { Dashboard } from './Dashboard'
import { EditorApp } from '../editor/EditorApp'
import { createRepository } from './repository'
import { navigate, toDashboard, toEditor, useRoute } from './router'
import type { ArtimusRepository } from '../persistence/repository'

export function AppShell() {
  const repoRef = useRef<ArtimusRepository | null>(null)
  if (!repoRef.current) repoRef.current = createRepository()
  const repo = repoRef.current

  const route = useRoute()

  if (route.name === 'editor') {
    return (
      <EditorApp
        key={route.architectureId}
        repo={repo}
        architectureId={route.architectureId}
        onBack={() => navigate(toDashboard())}
      />
    )
  }

  return <Dashboard repo={repo} onOpenArchitecture={(id) => navigate(toEditor(id))} />
}
