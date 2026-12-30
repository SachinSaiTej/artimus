/**
 * Application root. Owns the single repository instance and routes between the
 * dashboard and the editor. Both views are deep-linkable via the hash router, so
 * a refresh restores the current view (dashboard, or the open architecture).
 */
import { lazy, Suspense, useRef } from 'react'
import { Dashboard } from './Dashboard'
import { createRepository } from './repository'
import { navigate, toDashboard, toEditor, toFeatures, toProject, useRoute } from './router'
import type { ArtimusRepository } from '../persistence/repository'

// The editor (React Flow, simulation engine, panels) is the heavy part of the app;
// load it on demand so the dashboard paints from a small initial bundle.
const EditorApp = lazy(() => import('../editor/EditorApp').then((m) => ({ default: m.EditorApp })))
const SharedView = lazy(() => import('../share/SharedView').then((m) => ({ default: m.SharedView })))

const ProjectView = lazy(() => import('../project/ProjectView').then((m) => ({ default: m.ProjectView })))

const FeaturesPage = lazy(() => import('../guides/FeaturesPage').then((m) => ({ default: m.FeaturesPage })))
const LearnView = lazy(() => import('../guides/LearnView').then((m) => ({ default: m.LearnView })))

export function AppShell() {
  const repoRef = useRef<ArtimusRepository | null>(null)
  if (!repoRef.current) repoRef.current = createRepository()
  const repo = repoRef.current

  const route = useRoute()

  if (route.name === 'editor') {
    return (
      <Suspense fallback={<LoadingEditor />}>
        <EditorApp
          key={route.architectureId}
          repo={repo}
          architectureId={route.architectureId}
          onBack={() => navigate(toDashboard())}
          onOpenArchitecture={(id) => navigate(toEditor(id))}
          onOpenProject={(id) => navigate(toProject(id))}
          code={route.code}
          onCode={(code) => navigate(toEditor(route.architectureId, code))}
        />
      </Suspense>
    )
  }

  if (route.name === 'project') {
    return (
      <Suspense fallback={<LoadingEditor />}>
        <ProjectView
          key={route.projectId}
          repo={repo}
          projectId={route.projectId}
          code={route.code}
          onCode={(code) => navigate(toProject(route.projectId, code))}
          onBack={() => navigate(toDashboard())}
          onOpenArchitecture={(id) => navigate(toEditor(id))}
          onOpenProject={(id) => navigate(toProject(id))}
        />
      </Suspense>
    )
  }

  if (route.name === 'shared') {
    return (
      <Suspense fallback={<LoadingEditor />}>
        <SharedView
          payload={route.payload}
          repo={repo}
          onBack={() => navigate(toDashboard())}
          onOpenArchitecture={(id) => navigate(toEditor(id))}
        />
      </Suspense>
    )
  }

  if (route.name === 'features') {
    return (
      <Suspense fallback={<LoadingEditor />}>
        <FeaturesPage onBack={() => navigate(toDashboard())} />
      </Suspense>
    )
  }

  if (route.name === 'learn') {
    return (
      <Suspense fallback={<LoadingEditor />}>
        <LearnView key={route.guideId} guideId={route.guideId} onLeave={() => navigate(toFeatures())} />
      </Suspense>
    )
  }

  return <Dashboard repo={repo} onOpenArchitecture={(id) => navigate(toEditor(id))} onOpenProject={(id) => navigate(toProject(id))} />
}

function LoadingEditor() {
  return (
    <div
      role="status"
      style={{
        position: 'absolute',
        inset: 0,
        display: 'grid',
        placeItems: 'center',
        background: 'var(--color-background)',
        color: 'var(--color-subtle)',
        fontFamily: 'var(--font-sans)',
        fontSize: 13,
      }}
    >
      Loading editor…
    </div>
  )
}
