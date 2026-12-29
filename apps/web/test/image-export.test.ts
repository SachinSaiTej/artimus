import { describe, it, expect } from 'vitest'
import { imageFrame, pngPixelRatio, IMAGE_PADDING } from '@/editor/image-export'
import { exportFileName } from '@/persistence/io'
import { createEmptyAalDocument } from '@artimus/aal-spec'

describe('imageFrame', () => {
  it('pads the node bounds and shifts the top-left corner to the padding', () => {
    const frame = imageFrame({ x: -120, y: 40, width: 800, height: 300 })
    expect(frame.width).toBe(800 + IMAGE_PADDING * 2)
    expect(frame.height).toBe(300 + IMAGE_PADDING * 2)
    expect(frame.transform).toBe(`translate(${IMAGE_PADDING + 120}px, ${IMAGE_PADDING - 40}px) scale(1)`)
  })

  it('rounds fractional bounds to whole pixels', () => {
    const frame = imageFrame({ x: 0.4, y: 0.6, width: 100.2, height: 50.1 }, 10)
    expect(frame).toEqual({ width: 121, height: 71, transform: 'translate(10px, 9px) scale(1)' })
  })
})

describe('pngPixelRatio', () => {
  it('uses 2× for normal diagrams', () => {
    expect(pngPixelRatio(imageFrame({ x: 0, y: 0, width: 1200, height: 600 }))).toBe(2)
  })

  it('scales down so huge diagrams stay under the browser canvas limit', () => {
    const frame = imageFrame({ x: 0, y: 0, width: 20_000, height: 400 })
    const ratio = pngPixelRatio(frame)
    expect(ratio).toBeLessThan(1)
    expect(frame.width * ratio).toBeLessThanOrEqual(16_384)
  })
})

describe('exportFileName extensions', () => {
  it('defaults to .aal.json and supports image extensions', () => {
    const doc = createEmptyAalDocument({ id: 'x', name: 'URL Shortener' })
    expect(exportFileName(doc)).toBe('url-shortener.aal.json')
    expect(exportFileName(doc, 'png')).toBe('url-shortener.png')
    expect(exportFileName(doc, 'svg')).toBe('url-shortener.svg')
  })
})
