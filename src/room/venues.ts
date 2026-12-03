/**
 * Venue presets: the room size, where the stage sits, and the seating and
 * pitch drawn in 2D and 3D. Sizes are our own round figures for generic
 * venues, not measurements of any real building. Seating is a drawing
 * only: it never changes a level or a delay.
 *
 * Positions are in metres from the room's top-left corner, x right, y down.
 */

import type { Point } from '../acoustics/geometry'

export type VenueId = 'hall' | 'small-auditorium' | 'big-auditorium' | 'convention-centre' | 'stadium'

export interface Venue {
  id: VenueId
  name: string
  description: string
  widthM: number
  lengthM: number
  /** How far the stage sits from the top wall at the venue's own size, in metres. */
  stageInsetM: number
  /** Wall height in the 3D view, in metres, or null for an open-air venue with no walls or roof. */
  wallHeightM: number | null
}

/** A block of seats. Raked seats step up in rows towards their high side. */
export interface SeatingZone {
  x: number
  y: number
  width: number
  height: number
  /** The side of the block that is highest (the back row). */
  highSide: 'top' | 'bottom' | 'left' | 'right'
  /** Height of the front row and the back row, in metres. Equal for flat seating. */
  frontHeightM: number
  backHeightM: number
  /** Depth of one row of seats, in metres. */
  rowDepthM: number
}

/** Stadium stands are 20 m deep, or less in a stadium shrunk below 120 m. */
function standDepthM(widthM: number, lengthM: number): number {
  return Math.min(20, widthM / 6, lengthM / 6)
}

/** How far the stage sits from the top wall: in front of the top stand in a stadium, against the wall elsewhere. */
export function stageInsetM(venueId: VenueId, widthM: number, lengthM: number): number {
  return venueId === 'stadium' ? standDepthM(widthM, lengthM) : 0
}

const BASE: Omit<Venue, 'stageInsetM'>[] = [
  {
    id: 'hall',
    name: 'Hall',
    description: 'A plain flat room with no fixed seats.',
    widthM: 20,
    lengthM: 20,
    wallHeightM: 8,
  },
  {
    id: 'small-auditorium',
    name: 'Small auditorium',
    description: 'One raked block of seats facing the stage.',
    widthM: 25,
    lengthM: 30,
    wallHeightM: 10,
  },
  {
    id: 'big-auditorium',
    name: 'Big auditorium',
    description: 'Convention-centre style: floor seats, a big raked section at the back and side seating.',
    widthM: 70,
    lengthM: 60,
    wallHeightM: 18,
  },
  {
    id: 'convention-centre',
    name: 'Convention centre (Hillsong-style)',
    description:
      'An estimate, not from real plans: floor seats on level 1 and a raised main level (level 2) around the back and sides, sized for about 3,300 seats.',
    widthM: 56,
    lengthM: 52,
    wallHeightM: 16,
  },
  {
    id: 'stadium',
    name: 'Soccer stadium',
    description: 'A pitch with stands all round. The stage is at one end of the pitch. Open air.',
    widthM: 120,
    lengthM: 160,
    wallHeightM: null,
  },
]

export const VENUES: Venue[] = BASE.map((v) => ({ ...v, stageInsetM: stageInsetM(v.id, v.widthM, v.lengthM) }))

export function getVenue(id: VenueId): Venue {
  return VENUES.find((v) => v.id === id) ?? VENUES[0]
}

function zone(z: SeatingZone): SeatingZone[] {
  return z.width > 0.5 && z.height > 0.5 ? [z] : []
}

/**
 * The seating blocks for a venue at a given room size. `stageFrontY` is how
 * far the front of the stage is from the top wall, so seats start in front
 * of it.
 */
export function seatingZones(venueId: VenueId, widthM: number, lengthM: number, stageFrontY: number): SeatingZone[] {
  const W = widthM
  const L = lengthM
  const row = 0.9
  switch (venueId) {
    case 'hall':
      return []
    case 'small-auditorium': {
      const start = stageFrontY + 3
      return zone({
        x: 1.5,
        y: start,
        width: W - 3,
        height: L - 1 - start,
        highSide: 'bottom',
        frontHeightM: 0.3,
        backHeightM: 3,
        rowDepthM: row,
      })
    }
    case 'big-auditorium': {
      const floorStart = stageFrontY + 3
      const floorEnd = floorStart + (L - floorStart) * 0.45
      return [
        // Flat floor seats in front of the stage.
        ...zone({
          x: W * 0.2,
          y: floorStart,
          width: W * 0.6,
          height: floorEnd - floorStart,
          highSide: 'bottom',
          frontHeightM: 0,
          backHeightM: 0,
          rowDepthM: row,
        }),
        // The big raked section at the back.
        ...zone({
          x: 2,
          y: floorEnd + 2,
          width: W - 4,
          height: L - 1 - (floorEnd + 2),
          highSide: 'bottom',
          frontHeightM: 0.5,
          backHeightM: 8,
          rowDepthM: row,
        }),
        // Side seating along each wall, rising towards it.
        ...zone({
          x: 1,
          y: stageFrontY + 2,
          width: W * 0.15 - 1,
          height: floorEnd - (stageFrontY + 2),
          highSide: 'left',
          frontHeightM: 0.5,
          backHeightM: 4,
          rowDepthM: row,
        }),
        ...zone({
          x: W * 0.85,
          y: stageFrontY + 2,
          width: W * 0.15 - 1,
          height: floorEnd - (stageFrontY + 2),
          highSide: 'right',
          frontHeightM: 0.5,
          backHeightM: 4,
          rowDepthM: row,
        }),
      ]
    }
    case 'convention-centre': {
      // Based only on public listings for Hillsong Convention Centre: two seating levels
      // (level 1 on the floor, level 2 the main level) and up to 3,300 seats. The shape is our estimate.
      const floorStart = stageFrontY + 3
      const floorEnd = L * 0.62
      const sideW = W * 0.15
      return [
        // Level 1: flat floor seats in front of the stage.
        ...zone({
          x: W * 0.18,
          y: floorStart,
          width: W * 0.64,
          height: floorEnd - floorStart,
          highSide: 'bottom',
          frontHeightM: 0,
          backHeightM: 0,
          rowDepthM: row,
        }),
        // Level 2: the raised main level across the back, stepping up towards the back wall.
        ...zone({
          x: 2,
          y: floorEnd + 2,
          width: W - 4,
          height: L - 1 - (floorEnd + 2),
          highSide: 'bottom',
          frontHeightM: 3,
          backHeightM: 9,
          rowDepthM: row,
        }),
        // Level 2 continues down both sides, stepping up towards each wall.
        ...zone({
          x: 1,
          y: stageFrontY + 2,
          width: sideW,
          height: floorEnd + 2 - (stageFrontY + 2),
          highSide: 'left',
          frontHeightM: 3,
          backHeightM: 6,
          rowDepthM: row,
        }),
        ...zone({
          x: W - 1 - sideW,
          y: stageFrontY + 2,
          width: sideW,
          height: floorEnd + 2 - (stageFrontY + 2),
          highSide: 'right',
          frontHeightM: 3,
          backHeightM: 6,
          rowDepthM: row,
        }),
      ]
    }
    case 'stadium': {
      const D = standDepthM(W, L)
      const stand = (z: Pick<SeatingZone, 'x' | 'y' | 'width' | 'height' | 'highSide'>): SeatingZone[] =>
        zone({ ...z, frontHeightM: 1, backHeightM: 15, rowDepthM: row })
      return [
        ...stand({ x: 0, y: 0, width: W, height: D, highSide: 'top' }),
        ...stand({ x: 0, y: L - D, width: W, height: D, highSide: 'bottom' }),
        ...stand({ x: 0, y: D, width: D, height: L - 2 * D, highSide: 'left' }),
        ...stand({ x: W - D, y: D, width: D, height: L - 2 * D, highSide: 'right' }),
      ]
    }
  }
}

/** The soccer pitch (up to 68 × 105 m, running down the room), or null if the venue has none. */
export function pitchRect(
  venueId: VenueId,
  widthM: number,
  lengthM: number,
): { x: number; y: number; width: number; height: number } | null {
  if (venueId !== 'stadium') return null
  const D = standDepthM(widthM, lengthM)
  const innerW = widthM - 2 * D
  const innerL = lengthM - 2 * D
  const width = Math.min(68, innerW - 6)
  const height = Math.min(105, innerL - 10)
  if (width <= 0 || height <= 0) return null
  return { x: D + (innerW - width) / 2, y: D + (innerL - height) / 2, width, height }
}

/** The height of the seat row under a point, or 0 if it is not in any seating block. */
export function seatHeightAt(zones: SeatingZone[], p: Point): number {
  let best = 0
  for (const z of zones) {
    if (p.x < z.x || p.x > z.x + z.width || p.y < z.y || p.y > z.y + z.height) continue
    const across = z.highSide === 'top' || z.highSide === 'bottom' ? z.height : z.width
    const fromLow = {
      bottom: p.y - z.y,
      top: z.y + z.height - p.y,
      right: p.x - z.x,
      left: z.x + z.width - p.x,
    }[z.highSide]
    const rows = Math.max(1, Math.ceil(across / z.rowDepthM))
    const rowIndex = Math.min(rows - 1, Math.max(0, Math.floor(fromLow / z.rowDepthM)))
    // Blend so the back row is exactly the back height, with no rounding creep.
    const f = (rowIndex + 1) / rows
    best = Math.max(best, z.frontHeightM * (1 - f) + z.backHeightM * f)
  }
  return best
}

/** Floor area per seat, aisles included, in square metres. Our working figure for estimating capacity. */
export const SEAT_AREA_M2 = 0.65

/** A rough seat count for some seating blocks: their area divided by SEAT_AREA_M2. */
export function estimatedSeats(zones: SeatingZone[]): number {
  return Math.round(zones.reduce((sum, z) => sum + z.width * z.height, 0) / SEAT_AREA_M2)
}
