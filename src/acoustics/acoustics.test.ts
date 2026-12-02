import { describe, expect, it } from 'vitest'
import data from './hand-calculations.json'
import {
  TWICE_AS_LOUD_DB,
  combineLevels,
  delayTime,
  powerForIncrease,
  powerForTargetSpl,
  speedOfSound,
  splAtDistance,
} from './acoustics'

/**
 * Milestone 1 tests.
 *
 * Every expected number comes from hand-calculations.json, which people
 * own. Nothing in this file types an expected answer in by hand. The rule
 * tests (for example "drops by about 6 dB when the distance doubles")
 * compare the functions with themselves and need no data.
 *
 * A case whose expected value is still null fails with a message saying
 * so. It is never skipped.
 */

interface Case {
  id: string
  inputs: Record<string, number | number[]>
  expected: Record<string, number | null>
}

const cases = data.cases as unknown as Case[]
const tol = data.tolerance

function getCase(id: string): Case {
  const found = cases.find((c) => c.id === id)
  if (!found) throw new Error(`No case "${id}" in hand-calculations.json`)
  return found
}

function input(c: Case, key: string): number {
  const v = c.inputs[key]
  if (typeof v !== 'number') throw new Error(`${c.id}: inputs.${key} is not a number`)
  return v
}

function inputList(c: Case, key: string): number[] {
  const v = c.inputs[key]
  if (!Array.isArray(v)) throw new Error(`${c.id}: inputs.${key} is not a list`)
  return v
}

function expected(c: Case, key: string): number {
  const v = c.expected[key]
  if (v === null || v === undefined) {
    throw new Error(`${c.id}: expected.${key} is not filled in yet in hand-calculations.json`)
  }
  return v
}

/** Passes when actual is within the tolerance of the expected value. */
function expectWithin(actual: number, wanted: number, tolerance: number) {
  expect(Math.abs(actual - wanted)).toBeLessThanOrEqual(tolerance + 1e-9)
}

function splCase(id: string): number {
  const c = getCase(id)
  return splAtDistance(input(c, 'sensitivityDb'), input(c, 'powerW'), input(c, 'distanceM'))
}

function delayCase(id: string): number {
  const c = getCase(id)
  return delayTime(
    input(c, 'mainDistanceM'),
    input(c, 'delayDistanceM'),
    input(c, 'temperatureC'),
    input(c, 'offsetMs'),
  )
}

describe('speed of sound', () => {
  it('matches the value you chose for 20 °C', () => {
    const c = getCase('speed-of-sound-20c')
    expectWithin(
      speedOfSound(input(c, 'temperatureC')),
      expected(c, 'metresPerSecond'),
      tol.metresPerSecond,
    )
  })

  it('is faster on a 35 °C day', () => {
    expect(speedOfSound(35)).toBeGreaterThan(speedOfSound(20))
  })
})

describe('SPL at a distance from one speaker', () => {
  it('matches the worked example', () => {
    expectWithin(splCase('worked-example'), expected(getCase('worked-example'), 'splDb'), tol.db)
  })

  it.each(['exercise-1', 'exercise-2', 'exercise-7'])('matches %s', (id) => {
    expectWithin(splCase(id), expected(getCase(id), 'splDb'), tol.db)
  })

  it('drops by about 6 dB when the distance doubles', () => {
    const drop = splAtDistance(97, 100, 8) - splAtDistance(97, 100, 16)
    expectWithin(drop, 6, tol.db)
  })

  it('rises by about 3 dB when the power doubles', () => {
    const rise = splAtDistance(97, 200, 8) - splAtDistance(97, 100, 8)
    expectWithin(rise, 3, tol.db)
  })

  it('treats any distance under 1 m as 1 m (CLAUDE.md)', () => {
    const at1m = splAtDistance(97, 100, 1)
    expect(splAtDistance(97, 100, 0)).toBe(at1m)
    expect(splAtDistance(97, 100, 0.5)).toBe(at1m)
  })

  it('rejects 0 W or less as an input error (CLAUDE.md)', () => {
    expect(() => splAtDistance(97, 0, 8)).toThrow()
    expect(() => splAtDistance(97, -50, 8)).toThrow()
  })
})

describe('combining several speakers', () => {
  it.each(['exercise-3a', 'exercise-3b'])('matches %s', (id) => {
    const c = getCase(id)
    expectWithin(combineLevels(inputList(c, 'levelsDb')), expected(c, 'totalDb'), tol.db)
  })

  it('one speaker on its own is unchanged', () => {
    const level = inputList(getCase('exercise-3a'), 'levelsDb')[0]
    expectWithin(combineLevels([level]), level, tol.db)
  })
})

describe('delay time', () => {
  it.each(['exercise-4', 'exercise-5'])('matches %s', (id) => {
    expectWithin(delayCase(id), expected(getCase(id), 'delayMs'), tol.ms)
  })

  it('includes the precedence offset', () => {
    const c = getCase('exercise-4')
    const offset = input(c, 'offsetMs')
    const withOffset = delayTime(20, 5, 20, offset)
    const withoutOffset = delayTime(20, 5, 20, 0)
    expectWithin(withOffset - withoutOffset, offset, tol.ms)
  })

  it('gets shorter on a hot day', () => {
    expect(delayCase('exercise-5')).toBeLessThan(delayCase('exercise-4'))
  })

  it('is never negative: clamped to 0 ms (CLAUDE.md)', () => {
    // Delay speaker 20 m from the listener, mains only 5 m away.
    expect(delayTime(5, 20, 20, 0)).toBe(0)
    expect(delayTime(5, 20, 20, 10)).toBe(0)
  })
})

describe('amplifier power for a target SPL', () => {
  it('matches exercise 6', () => {
    const c = getCase('exercise-6')
    const increase = expected(c, 'increaseDb')
    expect(TWICE_AS_LOUD_DB).toBe(increase)
    expectWithin(powerForIncrease(input(c, 'startPowerW'), increase), expected(c, 'powerW'), tol.w)
  })

  it('needs ten times the power for 10 dB more', () => {
    const ratio = powerForTargetSpl(110, 97, 8) / powerForTargetSpl(100, 97, 8)
    expect(ratio).toBeCloseTo(10, 6)
  })

  it('gives back the target SPL when the power is fed into splAtDistance', () => {
    const power = powerForTargetSpl(100, 97, 8)
    expectWithin(splAtDistance(97, power, 8), 100, tol.db)
  })
})
