/**
 * The camera between levels: going in flies into the box that was opened until the
 * next level fills the screen, coming out flies back to that box. Both pictures move
 * as one, so the box and what is inside it stay in the same place.
 * Uses the browser's view transitions; without them, or with reduced motion, levels just switch.
 */
import { flushSync } from 'react-dom'
import { levelPath, serviceNode, unitNode, type CodeLocation } from '../code/location'
import type { Route } from './router'

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

const DURATION = 720
/** Boxes that are tiny on screen would otherwise turn into a blur. */
const MAX_ZOOM = 9
const NAME = 'stage'

let press: { x: number; y: number; at: number; node: Element | null; inStage: boolean } | null = null
if (typeof window !== 'undefined') {
  window.addEventListener(
    'pointerdown',
    (e) => {
      const target = e.target instanceof Element ? e.target : null
      press = { x: e.clientX, y: e.clientY, at: performance.now(), node: target?.closest('.react-flow__node') ?? null, inStage: Boolean(target?.closest('[data-stage]')) }
    },
    true,
  )
}
const pressed = () => (press && performance.now() - press.at < 1000 ? press : null)

/** Shows `to` by calling `apply`, with the camera where a level is entered or left. */
export function travel(from: Route, to: Route, apply: () => void): void {
  const direction = directionOf(from, to)
  if (!direction || !document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return apply()

  const before = stage()
  const outside = before?.getBoundingClientRect()
  const entered = direction === 'in' && before ? boxOf(before, from, to) : undefined
  name(before)
  const transition = document.startViewTransition(() => {
    flushSync(apply)
    name(stage())
  })
  const playing: Animation[] = []
  const animate = async (): Promise<void> => {
    await transition.ready
    // The new picture has been drawn once by now, so its boxes are where they will stay.
    const after = stage()
    const frame = direction === 'in' ? outside : after?.getBoundingClientRect()
    if (!frame) return
    const box = direction === 'in' ? entered : after ? boxOf(after, to, from) : undefined
    const { outer, inner } = cameraPath(box ?? middle(frame), frame)
    const still = 'translate(0%, 0%) scale(1)'
    const [old, next] = direction === 'in' ? [[still, outer], [inner, still]] : [[still, inner], [outer, still]]
    const easing = direction === 'in' ? 'cubic-bezier(0.5, 0, 0.25, 1)' : 'cubic-bezier(0.75, 0, 0.5, 1)'
    const play = (side: 'old' | 'new', frames: Keyframe[], timing: string) => playing.push(document.documentElement.animate(frames, { duration: DURATION, easing: timing, fill: 'both', pseudoElement: `::view-transition-${side}(${NAME})` }))
    play('old', old!.map((transform) => ({ transform })), easing)
    play('new', next!.map((transform) => ({ transform })), easing)
    play('old', [{ opacity: 1 }, { opacity: 1, offset: 0.3 }, { opacity: 0, offset: 0.6 }, { opacity: 0 }], 'linear')
    play('new', [{ opacity: 0 }, { opacity: 0, offset: 0.2 }, { opacity: 1, offset: 0.6 }, { opacity: 1 }], 'linear')
  }
  // Rejects when another move starts before this one has; that one takes over.
  animate().catch(() => {})
  const done = () => {
    playing.forEach((a) => a.cancel())
    name(null, transition)
  }
  transition.finished.then(done, done)
  current = transition
}
let current: ViewTransition | null = null

/** Only one element may carry the name, or the browser gives up. */
function name(element: HTMLElement | null | undefined, only?: ViewTransition): void {
  if (only && only !== current) return
  document.querySelectorAll<HTMLElement>('[data-stage]').forEach((e) => e.style.removeProperty('view-transition-name'))
  element?.style.setProperty('view-transition-name', NAME)
}

/** The picture on screen: a code level lies on top of the diagram. */
const stage = (): HTMLElement | null => document.querySelector<HTMLElement>('[data-stage="code"]') ?? document.querySelector<HTMLElement>('[data-stage="diagram"]')

const placeOf = (route: Route): { shell: string; code?: CodeLocation } | null =>
  route.name === 'editor' ? { shell: `editor ${route.architectureId}`, code: route.code } : route.name === 'project' ? { shell: `project ${route.projectId}`, code: route.code } : null

export function directionOf(from: Route, to: Route): 'in' | 'out' | null {
  const [a, b] = [placeOf(from), placeOf(to)]
  if (!a || !b || a.shell !== b.shell) return null
  if (!a.code || !b.code) return a.code ? 'out' : b.code ? 'in' : null
  // A method is chosen inside the class view; the camera stays.
  if (levelPath(a.code) === levelPath(b.code)) return null
  if (b.code.view === 'sequence') return 'in'
  if (a.code.view === 'sequence') return pressed()?.inStage ? 'in' : 'out'
  return a.code.unit && !b.code.unit && a.code.architecture === b.code.architecture ? 'out' : 'in'
}

/** Where, in the picture around it, a place is entered. */
function boxOf(picture: HTMLElement, around: Route, inside: Route): Rect | undefined {
  const code = placeOf(inside)?.code
  if (!code) return undefined
  const outer = placeOf(around)?.code
  const id = outer ? (code.view === 'code' && code.unit ? unitNode(code.unit) : undefined) : around.name === 'project' ? serviceNode(code.architecture) : code.view === 'code' ? code.component : undefined
  const known = id && picture.querySelector(`.react-flow__node[data-id="${CSS.escape(id)}"]`)
  const element = known || (picture.contains(pressed()?.node ?? null) ? pressed()!.node : null)
  if (!element) return undefined
  const frame = picture.getBoundingClientRect()
  const box = element.getBoundingClientRect()
  const visible = box.width > 0 && box.right > frame.left && box.left < frame.right && box.bottom > frame.top && box.top < frame.bottom
  return visible ? { x: box.x - frame.x, y: box.y - frame.y, width: box.width, height: box.height } : undefined
}

/** Without a box to fly to: towards the middle, and not as far. */
const middle = (frame: { width: number; height: number }): Rect => ({ x: frame.width * 0.3, y: frame.height * 0.3, width: frame.width * 0.4, height: frame.height * 0.4 })

/**
 * `outer`: the surrounding picture once the box fills the frame. `inner`: the picture
 * inside while it still lies in the box. Going from one to the other in step keeps both aligned.
 * In percent, because the frame itself may change its size on the way.
 */
export function cameraPath(box: Rect, frame: { width: number; height: number }): { outer: string; inner: string } {
  const zoom = Math.max(1, Math.min(MAX_ZOOM, frame.width / box.width, frame.height / box.height))
  const x = (frame.width / 2 - zoom * (box.x + box.width / 2)) / frame.width
  const y = (frame.height / 2 - zoom * (box.y + box.height / 2)) / frame.height
  const at = (dx: number, dy: number, scale: number) => `translate(${round(dx * 100)}%, ${round(dy * 100)}%) scale(${round(scale)})`
  return { outer: at(x, y, zoom), inner: at(-x / zoom, -y / zoom, 1 / zoom) }
}
const round = (n: number): number => Math.round(n * 10000) / 10000 || 0
