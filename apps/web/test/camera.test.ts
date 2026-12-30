import { describe, expect, it } from 'vitest'
import { cameraPath, directionOf } from '@/app/camera'
import { parseHash } from '@/app/router'

const numbers = (transform: string) => transform.match(/-?[\d.]+(?=[%)])/g)!.map(Number) as [number, number, number]

describe('the camera between levels', () => {
  const frame = { width: 1000, height: 800 }
  const box = { x: 100, y: 600, width: 200, height: 50 }

  it('brings the box to the middle, as large as fits', () => {
    const [x, y, zoom] = numbers(cameraPath(box, frame).outer)
    expect(zoom).toBe(5)
    expect((x / 100) * 1000 + zoom * 200).toBeCloseTo(500) // middle of the box
    expect((y / 100) * 800 + zoom * 625).toBeCloseTo(400)
  })

  it('starts the picture inside where the box is', () => {
    const [x, y, zoom] = numbers(cameraPath(box, frame).inner)
    expect(zoom).toBe(0.2)
    expect((x / 100) * 1000 + zoom * 500).toBeCloseTo(200)
    expect((y / 100) * 800 + zoom * 400).toBeCloseTo(625)
  })

  it.each([
    ['#/projects/p', '#/projects/p/code/a/orders', 'in'],
    ['#/projects/p/code/a/orders', '#/projects/p/code/a/orders/Order', 'in'],
    ['#/projects/p/code/a/orders/Order', '#/projects/p/code/a/orders', 'out'],
    ['#/projects/p/code/a/orders/Order', '#/projects/p', 'out'],
    ['#/architectures/a', '#/architectures/a/sequence/a/f', 'in'],
    ['#/architectures/a/sequence/a/f', '#/architectures/a', 'out'],
    ['#/projects/p/code/a/orders/Order', '#/projects/p/code/a/orders/Order/Order.pay', null],
    ['#/projects/p', '#/architectures/a', null],
    ['#/', '#/projects/p', null],
  ])('%s to %s: %s', (from, to, direction) => {
    expect(directionOf(parseHash(from), parseHash(to))).toBe(direction)
  })
})
