import { useMemo } from 'react'
import { contourLabels, contourSegments } from '../acoustics/contours'
import type { Point } from '../acoustics/geometry'
import { gridCentres, soundMapGrid, type Source } from '../acoustics/soundMap'
import { KEY_LEVELS_DB } from './soundMapLevels'

interface Props {
  widthM: number
  lengthM: number
  sources: Source[]
  /** Text size in metres, matching the rest of the room drawing. */
  fontM: number
  /** The id of a clipPath holding every speaker's sound path; the map is drawn only inside it. */
  clipPathId: string
  /** True for a point inside at least one sound path, so dB labels are only written there. */
  inside: (p: Point) => boolean
}

/** The grid is 0.5 m, or coarser in a big room so there are never more than 200 cells along a side. */
export function soundMapCellM(widthM: number, lengthM: number): number {
  return Math.max(0.5, Math.max(widthM, lengthM) / 200)
}

/**
 * The sound map, drawn inside the room SVG (units are metres): a line
 * every 6 dB, worked out on a fine grid of levels, with its level written
 * along it. It is drawn only inside the speakers' sound paths, with no
 * shading.
 */
export function SoundMapLayer({ widthM, lengthM, sources, fontM, clipPathId, inside }: Props) {
  const map = useMemo(() => {
    if (sources.length === 0) return null
    const cellM = soundMapCellM(widthM, lengthM)
    const grid = soundMapGrid(widthM, lengthM, cellM, sources)
    const { xs, ys } = gridCentres(widthM, lengthM, cellM)

    const contours = KEY_LEVELS_DB.map((level) => ({
      level,
      segments: contourSegments(grid.levels, xs, ys, level),
    }))
    return { contours }
  }, [widthM, lengthM, sources])

  // Labels depend on where the sound paths point, so they are worked out separately.
  const labels = useMemo(
    () => (map ? contourLabels(map.contours, fontM * 7, widthM, lengthM, fontM, inside) : []),
    [map, fontM, widthM, lengthM, inside],
  )

  if (!map) return null
  return (
    <g aria-hidden="true">
      <g clipPath={`url(#${clipPathId})`}>
        {map.contours.map(({ level, segments }) => (
          <path key={level} className="contour" d={segments.map(([a, b]) => `M${a.x} ${a.y}L${b.x} ${b.y}`).join('')} />
        ))}
      </g>
      {labels.map((l, i) => (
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
