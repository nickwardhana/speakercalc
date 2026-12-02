import type { Point } from '../acoustics/geometry'
import type { SoundMapGrid } from '../acoustics/soundMap'
import { levelColour } from './soundMapColours'

/**
 * Paint a sound map grid onto a small canvas, one pixel per cell, ready to
 * be stretched over the room. Cells whose centre is not `inside` are left
 * see-through (used by the 3D view to show only the sound paths).
 */
export function soundMapCanvas(
  grid: SoundMapGrid,
  xs: number[],
  ys: number[],
  inside: (p: Point) => boolean = () => true,
): HTMLCanvasElement | null {
  const canvas = document.createElement('canvas')
  canvas.width = grid.cols
  canvas.height = grid.rows
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const image = ctx.createImageData(grid.cols, grid.rows)
  grid.levels.forEach((db, i) => {
    const [r, g, b] = levelColour(db)
    const p = { x: xs[i % grid.cols], y: ys[Math.floor(i / grid.cols)] }
    image.data.set([r, g, b, inside(p) ? 255 : 0], i * 4)
  })
  ctx.putImageData(image, 0, 0)
  return canvas
}
