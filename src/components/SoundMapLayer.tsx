import { useMemo } from 'react'
import { contourLabels, contourSegments } from '../acoustics/contours'
import { gridCentres, soundMapGrid, type Source } from '../acoustics/soundMap'
import { KEY_LEVELS_DB, levelColour } from './soundMapColours'

interface Props {
  widthM: number
  lengthM: number
  sources: Source[]
  /** Text size in metres, matching the rest of the room drawing. */
  fontM: number
}

/** The grid is 0.5 m, or coarser in a big room so there are never more than 200 cells along a side. */
export function soundMapCellM(widthM: number, lengthM: number): number {
  return Math.max(0.5, Math.max(widthM, lengthM) / 200)
}

/**
 * The shaded sound map, drawn inside the room SVG (units are metres).
 * Each grid cell becomes one pixel of a small picture, which the browser
 * stretches over the room and blends smoothly, so the map is shaded
 * rather than blocky. A thin line marks each colour step (every 5 dB),
 * with its level written along it.
 */
export function SoundMapLayer({ widthM, lengthM, sources, fontM }: Props) {
  const map = useMemo(() => {
    if (sources.length === 0) return null
    const cellM = soundMapCellM(widthM, lengthM)
    const grid = soundMapGrid(widthM, lengthM, cellM, sources)
    const { xs, ys } = gridCentres(widthM, lengthM, cellM)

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

    const contours = KEY_LEVELS_DB.map((level) => ({ level, segments: contourSegments(grid.levels, xs, ys, level) }))
    const labels = contourLabels(contours, fontM * 7, widthM, lengthM, fontM)
    return { href: canvas.toDataURL(), contours, labels }
  }, [widthM, lengthM, sources, fontM])

  if (!map) return null
  return (
    <g aria-hidden="true">
      <image
        className="sound-map"
        href={map.href}
        x={0}
        y={0}
        width={widthM}
        height={lengthM}
        preserveAspectRatio="none"
      />
      {map.contours.map(({ level, segments }) => (
        <path
          key={level}
          className="contour"
          d={segments.map(([a, b]) => `M${a.x} ${a.y}L${b.x} ${b.y}`).join('')}
        />
      ))}
      {map.labels.map((l, i) => (
        <text
          key={i}
          className="contour-label"
          x={l.x}
          y={l.y}
          textAnchor="middle"
          dominantBaseline="middle"
          fontSize={fontM * 0.7}
          strokeWidth={fontM * 0.25}
        >
          {l.level} dB
        </text>
      ))}
    </g>
  )
}
