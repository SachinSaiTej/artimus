/**
 * Minimal dependency-free hash router. Three routes are enough for the product
 * shell today: the dashboard, a single architecture in the editor, and a shared design. Hash
 * routing keeps deep links + refresh working on a static Vite SPA with no server
 * rewrite rules. A real router can replace this behind the same `Route` type.
 */
import { useSyncExternalStore } from 'react'

export type Route =
  | { name: 'dashboard' }
  | { name: 'editor'; architectureId: string }
  | { name: 'shared'; payload: string }

export function toDashboard(): string {
  return '#/'
}

export function toEditor(architectureId: string): string {
  return `#/architectures/${architectureId}`
}

/** The payload is a whole design: see share/link.ts. */
export function toShared(payload: string): string {
  return `#/share/${payload}`
}

export function parseHash(hash: string): Route {
  const path = hash.replace(/^#/, '')
  const match = /^\/architectures\/([^/]+)$/.exec(path)
  if (match) return { name: 'editor', architectureId: decodeURIComponent(match[1]!) }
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
