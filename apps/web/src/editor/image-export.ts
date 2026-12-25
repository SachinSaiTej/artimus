/**
 * PNG/SVG export of the whole diagram (not just the visible viewport), including
 * whatever overlay is on screen (simulation heat, faults, diff tints, SPOF tags).
 * html-to-image is loaded on demand so it stays out of the editor chunk.
 */
import { getNodesBounds, type Node } from '@xyflow/react'

export type ImageFormat = 'png' | 'svg'

export interface ImageFrame {
  width: number
  height: number
  /** CSS transform that moves the diagram's top-left corner to (padding, padding). */
  transform: string
}

export const IMAGE_PADDING = 48
/** Browsers refuse canvases much beyond this; scale down PNGs that would exceed it. */
const MAX_CANVAS_SIDE = 16_384

/** Frame that fits every node, at scale 1, with padding on all sides. */
export function imageFrame(
  bounds: { x: number; y: number; width: number; height: number },
  padding = IMAGE_PADDING,
): ImageFrame {
  const width = Math.ceil(bounds.width + padding * 2)
  const height = Math.ceil(bounds.height + padding * 2)
  const dx = Math.round(padding - bounds.x)
  const dy = Math.round(padding - bounds.y)
  return { width, height, transform: `translate(${dx}px, ${dy}px) scale(1)` }
}

/** Device-pixel ratio for a crisp PNG that still fits the browser's canvas limit. */
export function pngPixelRatio(frame: ImageFrame, preferred = 2): number {
  const largest = Math.max(frame.width, frame.height)
  return Math.max(0.25, Math.min(preferred, MAX_CANVAS_SIDE / largest))
}

/** Render the diagram to a data URL. Must run in the browser with the editor mounted. */
export async function renderDiagramImage(
  format: ImageFormat,
  nodes: readonly Node[],
  backgroundColor: string,
): Promise<string> {
  const viewport = document.querySelector<HTMLElement>('.react-flow__viewport')
  if (!viewport) throw new Error('The diagram is not on screen.')
  if (nodes.length === 0) throw new Error('The diagram is empty.')
  const frame = imageFrame(getNodesBounds([...nodes]))
  const { toPng, toSvg } = await import('html-to-image')
  const options = {
    backgroundColor,
    width: frame.width,
    height: frame.height,
    style: { width: `${frame.width}px`, height: `${frame.height}px`, transform: frame.transform },
  }
  return format === 'png'
    ? toPng(viewport, { ...options, pixelRatio: pngPixelRatio(frame) })
    : toSvg(viewport, options)
}
