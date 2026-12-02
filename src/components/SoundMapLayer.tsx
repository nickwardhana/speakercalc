import { useMemo } from 'react'
import { soundMapGrid, type Source } from '../acoustics/soundMap'
import { levelColour } from './soundMapColours'

interface Props {
  widthM: number
  lengthM: number
  sources: Source[]
}

/** The grid is 0.5 m, or coarser in a big room so there are never more than 200 cells along a side. */
export function soundMapCellM(widthM: number, lengthM: number): number {
  return Math.max(0.5, Math.max(widthM, lengthM) / 200)
}

/**
 * The shaded sound map, drawn inside the room SVG (units are metres).
 * Each grid cell becomes one pixel of a small picture, which the browser
 * stretches over the room and blends smoothly, so the map is shaded
 * rather than blocky.
 */
export function SoundMapLayer({ widthM, lengthM, sources }: Props) {
  const href = useMemo(() => {
    if (sources.length === 0) return null
    const grid = soundMapGrid(widthM, lengthM, soundMapCellM(widthM, lengthM), sources)
    const canvas = document.createElement('canvas')
    canvas.width = grid.cols
    canvas.height = grid.rows
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    const image = ctx.createImageData(grid.cols, grid.rows)
    grid.levels.forEach((db, i) => {
      const [r, g, b] = levelColour(db)
      image.data.set([r, g, b, 255], i * 4)
    })
    ctx.putImageData(image, 0, 0)
    return canvas.toDataURL()
  }, [widthM, lengthM, sources])

  if (!href) return null
  // The picture's last row and column may be a smaller cell, so it is drawn exactly over the room.
  return (
    <image
      className="sound-map"
      href={href}
      x={0}
      y={0}
      width={widthM}
      height={lengthM}
      preserveAspectRatio="none"
      aria-hidden="true"
    />
  )
}
