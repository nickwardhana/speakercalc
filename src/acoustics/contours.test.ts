import { describe, expect, it } from 'vitest'
import { contourLabels, contourSegments } from './contours'
import { combinedLevelAt, gridCentres, soundMapGrid, type Source } from './soundMap'

describe('contour lines', () => {
  it('crosses a simple 2 × 2 grid halfway between a low and a high side', () => {
    // Left column 0, right column 10; the 5 line runs straight down the middle.
    const segs = contourSegments([0, 10, 0, 10], [0, 1], [0, 1], 5)
    expect(segs).toHaveLength(1)
    const xs = segs[0].map((p) => p.x)
    expect(xs[0]).toBeCloseTo(0.5)
    expect(xs[1]).toBeCloseTo(0.5)
  })

  it('finds nothing when the level is outside the grid values', () => {
    expect(contourSegments([0, 10, 0, 10], [0, 1], [0, 1], 50)).toEqual([])
  })

  it('splits a saddle into two pieces', () => {
    expect(contourSegments([10, 0, 0, 10], [0, 1], [0, 1], 5)).toHaveLength(2)
  })

  it('puts each sound map contour where the level really is that value', () => {
    const src: Source = { x: 10, y: 5, sensitivityDb: 97, powerW: 300 }
    const grid = soundMapGrid(20, 20, 0.5, [src])
    const { xs, ys } = gridCentres(20, 20, 0.5)
    const level = 100
    const segs = contourSegments(grid.levels, xs, ys, level)
    expect(segs.length).toBeGreaterThan(0)
    for (const [a] of segs) {
      expect(Math.abs((combinedLevelAt(a, [src]) as number) - level)).toBeLessThan(0.5)
    }
  })
})

describe('contour labels', () => {
  const line = (level: number, y: number) => ({
    level,
    segments: Array.from({ length: 20 }, (_, i) => [
      { x: i, y },
      { x: i + 1, y },
    ]) as [{ x: number; y: number }, { x: number; y: number }][],
  })

  it('labels a long line several times, spaced apart', () => {
    const labels = contourLabels([line(90, 10)], 5, 20, 20, 1)
    expect(labels.length).toBeGreaterThan(1)
    for (let i = 1; i < labels.length; i++) {
      expect(Math.hypot(labels[i].x - labels[i - 1].x, labels[i].y - labels[i - 1].y)).toBeGreaterThanOrEqual(5)
    }
    expect(labels.every((l) => l.level === 90)).toBe(true)
  })

  it('keeps labels inside the margin from the walls', () => {
    const labels = contourLabels([line(90, 10)], 1, 20, 20, 2)
    expect(labels.every((l) => l.x >= 2 && l.x <= 18)).toBe(true)
  })

  it('keeps labels from different levels apart too', () => {
    const labels = contourLabels([line(90, 10), line(95, 10.5)], 5, 20, 20, 1)
    expect(labels.every((l) => l.level === 90)).toBe(true)
  })
})

describe('contour labels limited to an area', () => {
  it('only places labels where the area allows', () => {
    const segments = Array.from({ length: 20 }, (_, i) => [
      { x: i, y: 10 },
      { x: i + 1, y: 10 },
    ]) as [{ x: number; y: number }, { x: number; y: number }][]
    const labels = contourLabels([{ level: 90, segments }], 2, 20, 20, 0, (p) => p.x > 10)
    expect(labels.length).toBeGreaterThan(0)
    expect(labels.every((l) => l.x > 10)).toBe(true)
  })
})
