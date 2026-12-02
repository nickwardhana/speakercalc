import { describe, expect, it } from 'vitest'
import data from './hand-calculations.json'
import { comfortBand, levelsAtListener } from './listener'
import { combineLevels, splAtDistance } from './acoustics'

/**
 * Milestone 4 tests: the level a listener hears. Expected numbers come
 * from hand-calculations.json; the rest compare with the milestone 1
 * functions.
 */

interface Case {
  id: string
  inputs: Record<string, number>
  expected: Record<string, number | null>
}

function getCase(id: string): Case {
  const found = (data.cases as unknown as Case[]).find((c) => c.id === id)
  if (!found) throw new Error(`No case "${id}" in hand-calculations.json`)
  return found
}

describe('levels at a listener', () => {
  it('matches exercise 1 for one speaker straight in front', () => {
    const c = getCase('exercise-1')
    const expected = c.expected.splDb
    if (expected === null) throw new Error('exercise-1 has no expected value yet')
    const result = levelsAtListener({ x: 0, y: c.inputs.distanceM }, [
      { x: 0, y: 0, sensitivityDb: c.inputs.sensitivityDb, powerW: c.inputs.powerW },
    ])
    expect(Math.abs((result.combinedDb as number) - expected)).toBeLessThanOrEqual(data.tolerance.db)
  })

  it('gives each speaker its own level, in order, and combines them properly', () => {
    const listener = { x: 5, y: 10 }
    const a = { x: 2, y: 3, sensitivityDb: 97, powerW: 300 }
    const b = { x: 15, y: 4, sensitivityDb: 95, powerW: 100 }
    const result = levelsAtListener(listener, [a, b])
    expect(result.perSpeakerDb[0]).toBeCloseTo(splAtDistance(97, 300, Math.hypot(3, 7)), 10)
    expect(result.perSpeakerDb[1]).toBeCloseTo(splAtDistance(95, 100, Math.hypot(10, 6)), 10)
    expect(result.combinedDb).toBeCloseTo(combineLevels(result.perSpeakerDb), 10)
  })

  it('has no combined level with no speakers', () => {
    expect(levelsAtListener({ x: 1, y: 1 }, [])).toEqual({ perSpeakerDb: [], combinedDb: null })
  })
})

describe('how much a listener can handle (CLAUDE.md target and limit)', () => {
  it('is comfortable at or below the target', () => {
    expect(comfortBand(95, 95, 100)).toBe('comfortable')
    expect(comfortBand(70, 95, 100)).toBe('comfortable')
  })

  it('is loud between the target and the limit', () => {
    expect(comfortBand(95.1, 95, 100)).toBe('loud')
    expect(comfortBand(100, 95, 100)).toBe('loud')
  })

  it('is too loud above the limit', () => {
    expect(comfortBand(100.1, 95, 100)).toBe('too-loud')
  })
})
