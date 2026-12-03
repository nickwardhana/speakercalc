/**
 * Helpers for the 3D view. The 3D view is a drawing only: every level and
 * delay still uses the 2D floor-plan distances (CLAUDE.md).
 *
 * The scene uses three.js axes: x runs across the room (the same as the
 * plan), z runs down the room (the plan's y) and y points up.
 */

import { standingHeightOn, type Prop } from './props'
import type { Point } from '../acoustics/geometry'
import { stageRect, type Room } from './room'
import { seatHeightAt, seatingArcs, seatingZones } from './venues'

/** Ear height of a listener, for the drawing, in metres. */
export const LISTENER_HEIGHT_M = 1.75
/** How high sound paths and waves are drawn in an open-air venue with no roof, in metres. */
export const OPEN_AIR_TOP_M = 60

/** A plan position as a three.js position at height `up`. */
export function toScene(p: Point, up = 0): { x: number; y: number; z: number } {
  return { x: p.x, y: up, z: p.y }
}

/**
 * The three.js turn (about the up axis, in radians) for a speaker angle.
 * A box faces +z when unturned, which is 0° (down the room); plan angles
 * turn clockwise as seen from above, which is a negative turn in three.js.
 */
export function speakerYawRad(angleDeg: number): number {
  return (-angleDeg * Math.PI) / 180
}

/**
 * How high the surface is at a point: the stage height on the stage (edges
 * included), the seat row height in the seats, otherwise the floor; the
 * top of a stage riser or a seat row lifts it further. Pass no props for
 * a riser or seat block itself.
 */
export function surfaceHeightAt(room: Room, p: Point, props: Prop[] = []): number {
  let top = baseSurfaceAt(room, p)
  // A stage riser or a row of seats lifts whatever stands on it. They sit on the stage or floor, never on each other.
  for (const r of props) {
    const lift = standingHeightOn(r, p)
    if (lift !== null) top = Math.max(top, baseSurfaceAt(room, r) + lift)
  }
  return top
}

/** The stage or seat height under a point, ignoring risers. */
function baseSurfaceAt(room: Room, p: Point): number {
  const s = stageRect(room)
  const onStage = p.x >= s.x && p.x <= s.x + s.width && p.y >= s.y && p.y <= s.y + s.height
  if (onStage) return room.stage.heightM
  return seatHeightAt(
    seatingZones(room.venueId, room.widthM, room.lengthM, s.y + s.height),
    p,
    seatingArcs(room.venueId, room.widthM, room.lengthM),
  )
}

/** A foldback wedge on the stage tilts up towards the performers by this much, in degrees. */
export const FOLDBACK_TILT_DEG = 35

/**
 * A direction in the 3D scene, as a unit vector, for a speaker at
 * `angleDeg` (plan angle). `offsetDeg` turns left or right of straight
 * ahead (positive turns towards the speaker's own right as seen from
 * behind it, which is a smaller plan angle) and `elevationDeg` tilts up.
 */
export function beamDirection(
  angleDeg: number,
  offsetDeg: number,
  elevationDeg: number,
): { x: number; y: number; z: number } {
  const yaw = speakerYawRad(angleDeg)
  const a = (offsetDeg * Math.PI) / 180
  const e = (elevationDeg * Math.PI) / 180
  const lx = Math.sin(a) * Math.cos(e)
  const ly = Math.sin(e)
  const lz = Math.cos(a) * Math.cos(e)
  return { x: lx * Math.cos(yaw) + lz * Math.sin(yaw), y: ly, z: -lx * Math.sin(yaw) + lz * Math.cos(yaw) }
}
