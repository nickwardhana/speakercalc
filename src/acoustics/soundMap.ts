/**
 * The sound map: the combined level from every speaker over a grid that
 * covers the room. It uses only splAtDistance and combineLevels, so it
 * follows the same rules (and the same 1 m clamp) as everything else.
 *
 * Positions are in metres from the room's top-left corner, x right, y down.
 */

import { combineLevels, splAtDistance } from './acoustics'
import { distance, type Point } from './geometry'

/** One speaker as the maths needs it. */
export interface Source extends Point {
  sensitivityDb: number
  /** Watts; must be above 0. */
  powerW: number
}

/** Combined level in dB at a point from all sources, or null when there are no sources. */
export function combinedLevelAt(point: Point, sources: Source[]): number | null {
  if (sources.length === 0) return null
  return combineLevels(sources.map((s) => splAtDistance(s.sensitivityDb, s.powerW, distance(point, s))))
}

export interface SoundMapGrid {
  /** Number of cells across and along the room. */
  cols: number
  rows: number
  /** The size of a full cell, in metres. The last row and column may be smaller, so the grid stops at the walls. */
  cellM: number
  /** Level in dB at the centre of each cell, row by row from the top-left. Empty when there are no sources. */
  levels: number[]
}

/** The centre of cell `i` along a side `sideM` long, split into cells `cellM` wide. */
function cellCentre(i: number, cellM: number, sideM: number): number {
  return (i * cellM + Math.min((i + 1) * cellM, sideM)) / 2
}

/** The level at the centre of every cell of a grid covering a widthM × lengthM room. */
export function soundMapGrid(widthM: number, lengthM: number, cellM: number, sources: Source[]): SoundMapGrid {
  const cols = Math.ceil(widthM / cellM)
  const rows = Math.ceil(lengthM / cellM)
  const levels: number[] = []
  if (sources.length > 0) {
    for (let r = 0; r < rows; r++) {
      const y = cellCentre(r, cellM, lengthM)
      for (let c = 0; c < cols; c++) {
        levels.push(combinedLevelAt({ x: cellCentre(c, cellM, widthM), y }, sources) as number)
      }
    }
  }
  return { cols, rows, cellM, levels }
}
