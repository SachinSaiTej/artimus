/**
 * Finds what a guide points at. A target is a CSS selector, or `text:Simulate` for the
 * control with exactly that text or label, or `has:orders` for one that contains it.
 * `A >> B` looks for B inside A.
 */
const CONTROLS = 'button, a, label, summary, select, input, textarea, [role="button"], [role="menuitem"], [role="radio"]'
const plain = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim()

function matches(root: ParentNode, target: string): Element[] {
  const wanted = /^(text|has):(.*)$/s.exec(target)
  if (!wanted) return [...root.querySelectorAll(target)]
  const [, how, text] = wanted as unknown as [string, string, string]
  return [...root.querySelectorAll(CONTROLS)].filter((e) => [e.textContent, e.getAttribute('aria-label')].some((t) => (how === 'text' ? plain(t) === text : plain(t).includes(text))))
}

const isShown = (e: Element) => {
  const { width, height } = e.getBoundingClientRect()
  return width > 0 && height > 0 && !e.closest('[data-guide], [inert]') && getComputedStyle(e).visibility !== 'hidden'
}

/** The first one on screen, also when it has to be scrolled to. */
export function find(target: string): Element | null {
  let roots: ParentNode[] = [document]
  for (const part of target.split(' >> ')) roots = roots.flatMap((root) => matches(root, part))
  return (roots as Element[]).find(isShown) ?? null
}

export function valueOf(target: string): string {
  const element = find(target)
  return element instanceof HTMLInputElement || element instanceof HTMLSelectElement || element instanceof HTMLTextAreaElement ? element.value : ''
}

export interface Box {
  x: number
  y: number
  width: number
  height: number
}

/** The part of an element that is not scrolled out of view; null when none of it is. */
export function visibleBox(element: Element): Box | null {
  const own = element.getBoundingClientRect()
  let [left, top, right, bottom] = [Math.max(0, own.left), Math.max(0, own.top), Math.min(innerWidth, own.right), Math.min(innerHeight, own.bottom)]
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    const { overflowX, overflowY } = getComputedStyle(parent)
    if (overflowX === 'visible' && overflowY === 'visible') continue
    const clip = parent.getBoundingClientRect()
    ;[left, top, right, bottom] = [Math.max(left, clip.left), Math.max(top, clip.top), Math.min(right, clip.right), Math.min(bottom, clip.bottom)]
  }
  return right - left > 2 && bottom - top > 2 ? { x: left, y: top, width: right - left, height: bottom - top } : null
}

/** The canvas is panned, not scrolled: scrolling to a box on it would shift the whole canvas. */
export function bringIntoView(element: Element): void {
  if (!element.closest('.react-flow')) element.scrollIntoView({ block: 'center', inline: 'nearest' })
}

const GAP = 16
const overlap = (a: Box, b: Box) => Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y))

/** Beside the first target where the card hides none of them, or else where it hides least. */
export function placeCard(targets: Box[], card: { width: number; height: number }, screen: { width: number; height: number }): { x: number; y: number } {
  const maxX = Math.max(GAP, screen.width - card.width - GAP)
  const maxY = Math.max(GAP, screen.height - card.height - GAP)
  const clamp = (n: number, max: number) => Math.min(max, Math.max(GAP, n))
  const bottom = { x: clamp((screen.width - card.width) / 2, maxX), y: maxY }
  const [first] = targets
  if (!first) return bottom
  const x = clamp(first.x + first.width / 2 - card.width / 2, maxX)
  const y = clamp(first.y + first.height / 2 - card.height / 2, maxY)
  const places = [
    { x: first.x + first.width + GAP, y },
    { x: first.x - card.width - GAP, y },
    { x, y: first.y + first.height + GAP },
    { x, y: first.y - card.height - GAP },
    bottom,
    { x: GAP, y: maxY },
    { x: maxX, y: maxY },
    { x: GAP, y: GAP },
    { x: maxX, y: GAP },
  ].filter((p) => p.x >= GAP && p.x <= maxX && p.y >= GAP && p.y <= maxY)
  const hidden = (p: { x: number; y: number }) => targets.reduce((sum, t) => sum + overlap({ ...p, ...card }, t), 0)
  return places.reduce((best, p) => (hidden(p) < hidden(best) ? p : best), places[0] ?? bottom)
}
