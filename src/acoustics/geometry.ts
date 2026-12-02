/**
 * Geometry helpers. Positions are in metres, measured from the room's
 * top-left corner when viewed from above. x runs right and y runs down,
 * away from the stage (the same as SVG).
 *
 * This file is the pattern for everything else in src/acoustics:
 * small pure functions, units in the doc comment, and a test file beside it.
 */

export interface Point {
  /** Metres across the room. */
  x: number
  /** Metres along the room. */
  y: number
}

/** Straight-line distance between two points, in metres. */
export function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y)
}
