/**
 * Minimal dependency-free hash router. A few routes are enough for the product
 * shell today: the dashboard, a single architecture in the editor, a whole project, and a shared design. Hash
 * routing keeps deep links + refresh working on a static Vite SPA with no server
 * rewrite rules. A real router can replace this behind the same `Route` type.
 */
import { useSyncExternalStore } from 'react'
import { codePath, parseCodePath, type CodeLocation } from '../code/location'

export type Route =
  | { name: 'dashboard' }
  | { name: 'editor'; architectureId: string; code?: CodeLocation }
  | { name: 'project'; projectId: string; code?: CodeLocation }
  | { name: 'shared'; payload: string }

export function toDashboard(): string {
  return '#/'
}

/** `code`: a place inside the code, shown on top of the diagram. */
export function toEditor(architectureId: string, code?: CodeLocation | null): string {
  return `#/architectures/${architectureId}${code ? codePath(code) : ''}`
}

export function toProject(projectId: string, code?: CodeLocation | null): string {
  return `#/projects/${projectId}${code ? codePath(code) : ''}`
}

/** The payload is a whole design: see share/link.ts. */
export function toShared(payload: string): string {
  return `#/share/${payload}`
}

export function parseHash(hash: string): Route {
  const path = hash.replace(/^#/, '')
  const match = /^\/(architectures|projects)\/([^/]+)((?:\/.*)?)$/.exec(path)
  const code = match?.[3] ? parseCodePath(match[3]) : undefined
  if (match && (code || !match[3])) {
    const id = decodeURIComponent(match[2]!)
    return match[1] === 'architectures' ? { name: 'editor', architectureId: id, ...(code ? { code } : {}) } : { name: 'project', projectId: id, ...(code ? { code } : {}) }
  }
  const shared = /^\/share\/([^/]+)$/.exec(path)
  if (shared) return { name: 'shared', payload: shared[1]! }
  return { name: 'dashboard' }
}

export function navigate(href: string): void {
  if (window.location.hash === href) return
  window.location.hash = href
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(
    subscribe,
    () => window.location.hash,
    () => '',
  )
  return parseHash(hash)
}
