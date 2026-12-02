/**
 * Helpers for the 3D view. The 3D view is a drawing only: every level and
 * delay still uses the 2D floor-plan distances (CLAUDE.md).
 *
 * The scene uses three.js axes: x runs across the room (the same as the
 * plan), z runs down the room (the plan's y) and y points up.
 */

import type { Point } from '../acoustics/geometry'
import { stageRect, type Room } from './room'

/** A speaker box's centre sits this high above the floor or stage it stands on, in metres. */
export const SPEAKER_STAND_M = 2
/** Ear height of a listener, for the drawing, in metres. */
export const LISTENER_HEIGHT_M = 1.75
/** Wall height in the drawing, in metres (the room-height default in CLAUDE.md). */
export const WALL_HEIGHT_M = 8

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

/** How high the surface is at a point: the stage height on the stage (edges included), otherwise the floor. */
export function surfaceHeightAt(room: Room, p: Point): number {
  const s = stageRect(room)
  const onStage = p.x >= s.x && p.x <= s.x + s.width && p.y >= s.y && p.y <= s.y + s.height
  return onStage ? room.stage.heightM : 0
}
