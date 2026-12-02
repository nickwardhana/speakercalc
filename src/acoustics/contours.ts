/**
 * Contour lines for the sound map: where the level crosses a given dB
 * value. Uses marching squares over the grid of cell-centre levels, with
 * straight-line interpolation along each edge. Pure geometry: no React.
 */

import type { Point } from './geometry'

export type Segment = [Point, Point]

/**
 * The pieces of the contour line at `level`.
 *
 * @param values levels row by row from the top-left, cols × rows long
 * @param xs the x of each column's point, in metres
 * @param ys the y of each row's point, in metres
 */
export function contourSegments(values: number[], xs: number[], ys: number[], level: number): Segment[] {
  const cols = xs.length
  const rows = ys.length
  const segments: Segment[] = []
  const at = (c: number, r: number) => values[r * cols + c]
  const above = (v: number) => v >= level
  /** The point on the edge from p (value a) to q (value b) where the level is crossed. */
  const cross = (p: Point, a: number, q: Point, b: number): Point => {
    const t = (level - a) / (b - a)
    return { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t }
  }

  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const corners = [
        { p: { x: xs[c], y: ys[r] }, v: at(c, r) }, // top-left
        { p: { x: xs[c + 1], y: ys[r] }, v: at(c + 1, r) }, // top-right
        { p: { x: xs[c + 1], y: ys[r + 1] }, v: at(c + 1, r + 1) }, // bottom-right
        { p: { x: xs[c], y: ys[r + 1] }, v: at(c, r + 1) }, // bottom-left
      ]
      // Edges in order: top, right, bottom, left. null where the edge is not crossed.
      const edges = corners.map((a, i) => {
        const b = corners[(i + 1) % 4]
        return above(a.v) !== above(b.v) ? cross(a.p, a.v, b.p, b.v) : null
      })
      const crossed = edges.filter((e): e is Point => e !== null)
      if (crossed.length === 2) {
        segments.push([crossed[0], crossed[1]])
      } else if (crossed.length === 4) {
        // A saddle: the average of the corners decides which pairs join.
        const centre = corners.reduce((sum, k) => sum + k.v, 0) / 4
        const [top, right, bottom, left] = edges as Point[]
        if (above(centre) === above(corners[0].v)) {
          segments.push([top, right], [bottom, left])
        } else {
          segments.push([left, top], [right, bottom])
        }
      }
    }
  }
  return segments
}

export interface ContourLabel extends Point {
  level: number
}

/**
 * Where to write each contour's level: at segment midpoints, keeping every
 * label at least `spacingM` from the others and `marginM` inside the walls,
 * so a long contour gets several labels and they never pile up.
 */
export function contourLabels(
  contours: { level: number; segments: Segment[] }[],
  spacingM: number,
  widthM: number,
  lengthM: number,
  marginM: number,
  /** Only places a label where this is true, for example inside a sound path. */
  allowed: (p: Point) => boolean = () => true,
): ContourLabel[] {
  const labels: ContourLabel[] = []
  for (const { level, segments } of contours) {
    for (const [a, b] of segments) {
      const x = (a.x + b.x) / 2
      const y = (a.y + b.y) / 2
      if (x < marginM || x > widthM - marginM || y < marginM || y > lengthM - marginM) continue
      if (!allowed({ x, y })) continue
      if (labels.every((l) => Math.hypot(l.x - x, l.y - y) >= spacingM)) labels.push({ x, y, level })
    }
  }
  return labels
}
