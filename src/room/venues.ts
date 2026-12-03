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
  /** How the walls look in the 3D view (drawing only), or null for an open-air venue. */
  walls: WallLook | null
}

/** Wall colour in the 3D view, and whether lights wash up the walls. Drawing only. */
export interface WallLook {
  colour: string
  wallWash: boolean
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
    walls: { colour: '#ffffff', wallWash: false },
  },
  {
    id: 'small-auditorium',
    name: 'Small auditorium',
    description: 'One raked block of seats facing the stage.',
    widthM: 25,
    lengthM: 30,
    wallHeightM: 10,
    walls: { colour: '#d9dce1', wallWash: false },
  },
  {
    id: 'big-auditorium',
    name: 'Big auditorium',
    description: 'Convention-centre style: floor seats, a big raked section at the back and side seating.',
    widthM: 70,
    lengthM: 60,
    wallHeightM: 18,
    walls: { colour: '#3a3d42', wallWash: true },
  },
  {
    id: 'convention-centre',
    name: 'Convention centre (Hillsong layout)',
    description:
      'Traced from Hillsong Convention Centre floor plans: level 1 floor seats in front of the platform, and a level 2 horseshoe of side blocks and a curved back section. The plans have no scale, so sizes are estimates.',
    widthM: 46,
    lengthM: 45,
    wallHeightM: 16,
    walls: { colour: '#0b0b0c', wallWash: false },
  },
  {
    id: 'stadium',
    name: 'Soccer stadium',
    description: 'A pitch with stands all round. The stage is at one end of the pitch. Open air.',
    widthM: 120,
    lengthM: 160,
    wallHeightM: null,
    walls: null,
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
      // Traced from the Level One and Level Two plans on Hillsong's Sydney Hills accessibility page.
      // The plans have no scale: one plan pixel was taken as 0.07 m, which puts the drawn seats near the
      // listed 2,200-seat theatre mode. Level 2 heights are our estimate. Sizes stretch with the room.
      const sx = W / 46
      const sy = L / 45
      const sideW = 9.8 * sx
      return [
        // Level 1: flat floor seats in straight rows in front of the platform.
        ...zone({
          x: W / 2 - (16.8 * sx) / 2,
          y: 12.6 * sy,
          width: 16.8 * sx,
          height: 18.5 * sy,
          highSide: 'bottom',
          frontHeightM: 0,
          backHeightM: 0,
          rowDepthM: row,
        }),
        // Level 2: the two long side blocks, facing in and stepping up towards each side wall.
        ...zone({
          x: 2.45 * sx,
          y: 6.65 * sy,
          width: sideW,
          height: 25.75 * sy,
          highSide: 'left',
          frontHeightM: 3,
          backHeightM: 7,
          rowDepthM: 1,
        }),
        ...zone({
          x: W - 2.45 * sx - sideW,
          y: 6.65 * sy,
          width: sideW,
          height: 25.75 * sy,
          highSide: 'right',
          frontHeightM: 3,
          backHeightM: 7,
          rowDepthM: 1,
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

/**
 * A curved block of seats: part of a ring around (cx, cy), between two
 * radii and two angles. Angles use the plan convention: 0° points straight
 * down the room, positive towards the left wall. Rows step up outwards.
 */
export interface SeatingArc {
  cx: number
  cy: number
  innerR: number
  outerR: number
  fromDeg: number
  toDeg: number
  frontHeightM: number
  backHeightM: number
  rowDepthM: number
}

/** The point on an arc at radius r and angle a (degrees, 0° straight down the room, positive to the left). */
export function arcPoint(arc: SeatingArc, r: number, deg: number): Point {
  const a = (deg * Math.PI) / 180
  return { x: arc.cx - r * Math.sin(a), y: arc.cy + r * Math.cos(a) }
}

/** The four corners of a curved block, plus the middle of its back edge. */
export function arcCorners(arc: SeatingArc): Point[] {
  return [
    arcPoint(arc, arc.innerR, arc.fromDeg),
    arcPoint(arc, arc.innerR, arc.toDeg),
    arcPoint(arc, arc.outerR, arc.fromDeg),
    arcPoint(arc, arc.outerR, arc.toDeg),
    arcPoint(arc, arc.outerR, (arc.fromDeg + arc.toDeg) / 2),
  ]
}

/** The curved seating blocks for a venue at a given room size. */
export function seatingArcs(venueId: VenueId, widthM: number, lengthM: number): SeatingArc[] {
  if (venueId !== 'convention-centre') return []
  // Level 2's curved back section, in concentric rows around a point near the platform.
  const s = Math.min(widthM / 46, lengthM / 45)
  return [
    {
      cx: widthM / 2,
      cy: 8 * (lengthM / 45),
      innerR: 23.5 * s,
      outerR: 36.5 * s,
      fromDeg: -36,
      toDeg: 36,
      frontHeightM: 3,
      backHeightM: 7.5,
      rowDepthM: 1,
    },
  ]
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

/** The height of a stepped row: `fromLow` metres in from the low edge of a block `across` metres deep. */
function rowHeight(fromLow: number, across: number, rowDepthM: number, frontM: number, backM: number): number {
  const rows = Math.max(1, Math.ceil(across / rowDepthM))
  const rowIndex = Math.min(rows - 1, Math.max(0, Math.floor(fromLow / rowDepthM)))
  // Blend so the back row is exactly the back height, with no rounding creep.
  const f = (rowIndex + 1) / rows
  return frontM * (1 - f) + backM * f
}

/** The height of the seat row under a point, or 0 if it is not in any seating block. */
export function seatHeightAt(zones: SeatingZone[], p: Point, arcs: SeatingArc[] = []): number {
  let best = 0
  for (const arc of arcs) {
    const dx = p.x - arc.cx
    const dy = p.y - arc.cy
    const r = Math.hypot(dx, dy)
    const deg = (Math.atan2(-dx, dy) * 180) / Math.PI
    if (r < arc.innerR || r > arc.outerR || deg < arc.fromDeg || deg > arc.toDeg) continue
    best = Math.max(
      best,
      rowHeight(r - arc.innerR, arc.outerR - arc.innerR, arc.rowDepthM, arc.frontHeightM, arc.backHeightM),
    )
  }
  for (const z of zones) {
    if (p.x < z.x || p.x > z.x + z.width || p.y < z.y || p.y > z.y + z.height) continue
    const across = z.highSide === 'top' || z.highSide === 'bottom' ? z.height : z.width
    const fromLow = {
      bottom: p.y - z.y,
      top: z.y + z.height - p.y,
      right: p.x - z.x,
      left: z.x + z.width - p.x,
    }[z.highSide]
    best = Math.max(best, rowHeight(fromLow, across, z.rowDepthM, z.frontHeightM, z.backHeightM))
  }
  return best
}

/** Floor area per seat, aisles included, in square metres. Our working figure for estimating capacity. */
export const SEAT_AREA_M2 = 0.65

/** A rough seat count for some seating blocks: their area divided by SEAT_AREA_M2. */
export function estimatedSeats(zones: SeatingZone[], arcs: SeatingArc[] = []): number {
  const rectArea = zones.reduce((sum, z) => sum + z.width * z.height, 0)
  const arcArea = arcs.reduce(
    (sum, a) => sum + 0.5 * (((a.toDeg - a.fromDeg) * Math.PI) / 180) * (a.outerR ** 2 - a.innerR ** 2),
    0,
  )
  return Math.round((rectArea + arcArea) / SEAT_AREA_M2)
}
