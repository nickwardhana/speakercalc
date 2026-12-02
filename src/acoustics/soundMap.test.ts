import { describe, expect, it } from 'vitest'
import { combineLevels, splAtDistance } from './acoustics'
import { distance } from './geometry'
import { combinedLevelAt, soundMapGrid, type Source } from './soundMap'

/**
 * Sound map tests (milestone 7, "See it"). The map only reuses the
 * milestone 1 formulas, which are checked against hand-calculations.json,
 * so these tests compare the map with those functions rather than with
 * typed-in answers.
 */

const a: Source = { x: 2, y: 3, sensitivityDb: 97, powerW: 300 }
const b: Source = { x: 15, y: 4, sensitivityDb: 95, powerW: 100 }

describe('combined level at a point', () => {
  it('is null with no speakers', () => {
    expect(combinedLevelAt({ x: 1, y: 1 }, [])).toBeNull()
  })

  it('is the single-speaker SPL with one speaker', () => {
    const p = { x: 10, y: 12 }
    expect(combinedLevelAt(p, [a])).toBeCloseTo(splAtDistance(97, 300, distance(p, a)), 10)
  })

  it('combines several speakers with combineLevels, not by adding dB', () => {
    const p = { x: 7, y: 9 }
    const expected = combineLevels([splAtDistance(97, 300, distance(p, a)), splAtDistance(95, 100, distance(p, b))])
    expect(combinedLevelAt(p, [a, b])).toBeCloseTo(expected, 10)
  })

  it('uses the 1 m clamp on top of a speaker', () => {
    expect(combinedLevelAt({ x: a.x, y: a.y }, [a])).toBeCloseTo(splAtDistance(97, 300, 1), 10)
  })
})

describe('the sound map grid', () => {
  it('covers the room exactly with whole cells', () => {
    const grid = soundMapGrid(20, 10, 0.5, [a])
    expect(grid.cols).toBe(40)
    expect(grid.rows).toBe(20)
    expect(grid.levels).toHaveLength(800)
  })

  it('adds a smaller last cell when the room is not a whole number of cells', () => {
    const grid = soundMapGrid(5.2, 5, 0.5, [a])
    expect(grid.cols).toBe(11)
    // The last column's centre is halfway between 5.0 m and the wall at 5.2 m.
    const lastInFirstRow = grid.levels[grid.cols - 1]
    expect(lastInFirstRow).toBeCloseTo(combinedLevelAt({ x: 5.1, y: 0.25 }, [a]) as number, 10)
  })

  it('gives each cell the level at its centre, row by row', () => {
    const grid = soundMapGrid(6, 4, 1, [a, b])
    const row = 2
    const col = 3
    expect(grid.levels[row * grid.cols + col]).toBeCloseTo(
      combinedLevelAt({ x: 3.5, y: 2.5 }, [a, b]) as number,
      10,
    )
  })

  it('is empty with no speakers', () => {
    expect(soundMapGrid(20, 20, 0.5, []).levels).toEqual([])
  })

  it('is loudest near a speaker and quieter further away', () => {
    const grid = soundMapGrid(20, 20, 1, [a])
    const near = grid.levels[3 * grid.cols + 2]
    const far = grid.levels[19 * grid.cols + 19]
    expect(near).toBeGreaterThan(far)
  })
})
