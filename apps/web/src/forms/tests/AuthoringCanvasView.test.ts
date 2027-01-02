import { describe, expect, it } from 'vitest'
import { startCanvasView } from '../canvas/useCanvasView'

describe('the first view of the canvas', () => {
  it('keeps a view that fits the tree clear of the zoom controls', () => {
    const fitted = { x: 200, y: 60, zoom: 1 }
    expect(startCanvasView(fitted, 0, 0)).toBe(fitted)
  })

  it('moves a tall first box out from under the zoom controls at the left edge', () => {
    // Fitted to its height, the box starts 40px in, where the controls stand over its foot.
    expect(startCanvasView({ x: 40, y: 40, zoom: 0.65 }, 0, 0)).toEqual({
      x: 64,
      y: 40,
      zoom: 0.65
    })
  })

  it('starts a tree too large to fit at its first box, not at its middle', () => {
    expect(startCanvasView({ x: -900, y: -300, zoom: 0.65 }, 100, -200)).toEqual({
      x: 64 - 65,
      y: 40 + 130,
      zoom: 0.65
    })
  })
})
