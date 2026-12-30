/**
 * Minimal dependency-free hash router. A few routes are enough for the product
 * shell today: the dashboard, a single architecture in the editor, a whole project, a shared design, and the feature guides. Hash
 * routing keeps deep links + refresh working on a static Vite SPA with no server
 * rewrite rules. A real router can replace this behind the same `Route` type.
 */
import { useEffect, useRef, useState } from 'react'
import { codePath, parseCodePath, type CodeLocation } from '../code/location'
import { travel } from './camera'

export type Route =
  | { name: 'dashboard' }
  | { name: 'editor'; architectureId: string; code?: CodeLocation }
  | { name: 'project'; projectId: string; code?: CodeLocation }
  | { name: 'shared'; payload: string }
  | { name: 'features' }
  | { name: 'learn'; guideId: string }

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

export function toFeatures(): string {
  return '#/features'
}

/** A live example: a guide on a practice copy. */
export function toLearn(guideId: string): string {
  return `#/learn/${guideId}`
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
  if (path === '/features') return { name: 'features' }
  const learn = /^\/learn\/([\w-]+)$/.exec(path)
  if (learn) return { name: 'learn', guideId: learn[1]! }
  return { name: 'dashboard' }
}

export function navigate(href: string): void {
  if (window.location.hash === href) return
  window.location.hash = href
}

/** The current route. Levels inside the code are reached with the camera, also by the browser's Back. */
export function useRoute(): Route {
  const [hash, setHash] = useState(() => window.location.hash)
  const shown = useRef(hash)
  useEffect(() => {
    const onChange = () => {
      const next = window.location.hash
      if (next === shown.current) return
      const from = parseHash(shown.current)
      shown.current = next
      travel(from, parseHash(next), () => setHash(next))
    }
    window.addEventListener('hashchange', onChange)
    onChange()
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  return parseHash(hash)
}
