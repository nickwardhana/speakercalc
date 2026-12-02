import { describe, expect, it } from 'vitest'
import realLibrary from '../../data/speakers.json'
import exampleLibrary from '../../data/speakers.example.json'
import badExample from '../../data/speakers.bad-example.json'
import { defaultPowerW, mergeLibrary, parseLibraryText, validateLibrary, type SpeakerModel } from './library'

/**
 * Milestone 3 tests for loading and checking speaker library files.
 * The limits come from CLAUDE.md. A bad entry is skipped with a clear
 * message, and a bad file never throws.
 */

const good = {
  id: 'test-12',
  manufacturer: 'Test Audio',
  model: 'T-12',
  description: '12 inch test box',
  sensitivityDb: 97,
  powerContinuousW: 300,
  maxSplDb: 122,
  impedanceOhms: 8,
  coverageHorizontalDeg: 90,
  coverageVerticalDeg: 60,
}

function fileWith(...speakers: unknown[]) {
  return { speakers }
}

describe('the real library in data/speakers.json', () => {
  it('loads all three checked models with no problems', () => {
    const result = validateLibrary(realLibrary)
    expect(result.problems).toEqual([])
    expect(result.models.map((m) => m.id)).toEqual(['jbl-srx812', 'martin-audio-cdd12', 'qsc-ad-s12'])
  })

  it('keeps the JBL max SPL as null, because JBL publishes only a peak figure', () => {
    const jbl = validateLibrary(realLibrary).models.find((m) => m.id === 'jbl-srx812')
    expect(jbl?.maxSplDb).toBeNull()
  })

  it('also accepts the made-up example file', () => {
    const result = validateLibrary(exampleLibrary)
    expect(result.problems).toEqual([])
    expect(result.models).toHaveLength(3)
  })
})

describe('checking each entry', () => {
  it('accepts a good entry unchanged', () => {
    const result = validateLibrary(fileWith(good))
    expect(result.problems).toEqual([])
    expect(result.models).toEqual([good])
  })

  it('accepts a null max SPL', () => {
    const result = validateLibrary(fileWith({ ...good, maxSplDb: null }))
    expect(result.problems).toEqual([])
    expect(result.models[0].maxSplDb).toBeNull()
  })

  it('skips an entry with a missing field and names the model and the field', () => {
    const { sensitivityDb: _dropped, ...missing } = good
    const result = validateLibrary(fileWith(missing, { ...good, id: 'other' }))
    expect(result.models.map((m) => m.id)).toEqual(['other'])
    expect(result.problems).toHaveLength(1)
    expect(result.problems[0]).toContain('T-12')
    expect(result.problems[0]).toContain('sensitivityDb')
  })

  it('skips a silly sensitivity of 900 dB with a clear message', () => {
    const result = validateLibrary(fileWith({ ...good, sensitivityDb: 900 }))
    expect(result.models).toEqual([])
    expect(result.problems[0]).toContain('T-12')
    expect(result.problems[0]).toContain('sensitivityDb')
    expect(result.problems[0]).toContain('900')
    expect(result.problems[0]).toContain('70')
    expect(result.problems[0]).toContain('115')
  })

  it.each([
    ['sensitivityDb', 69],
    ['sensitivityDb', 116],
    ['powerContinuousW', 0],
    ['powerContinuousW', 20001],
    ['maxSplDb', 79],
    ['maxSplDb', 151],
    ['impedanceOhms', 1],
    ['impedanceOhms', 33],
    ['coverageHorizontalDeg', 0],
    ['coverageVerticalDeg', 361],
  ])('rejects %s = %s as out of range', (field, value) => {
    const result = validateLibrary(fileWith({ ...good, [field]: value }))
    expect(result.models).toEqual([])
    expect(result.problems[0]).toContain(field)
  })

  it.each([
    ['sensitivityDb', 70],
    ['sensitivityDb', 115],
    ['powerContinuousW', 20000],
    ['coverageHorizontalDeg', 360],
  ])('accepts %s = %s at the edge of its range', (field, value) => {
    expect(validateLibrary(fileWith({ ...good, [field]: value })).problems).toEqual([])
  })

  it('rejects a number written as text', () => {
    const result = validateLibrary(fileWith({ ...good, sensitivityDb: '97' }))
    expect(result.models).toEqual([])
    expect(result.problems[0]).toContain('sensitivityDb')
  })

  it('rejects an empty model name', () => {
    const result = validateLibrary(fileWith({ ...good, model: '  ' }))
    expect(result.models).toEqual([])
    expect(result.problems[0]).toContain('model')
  })

  it('skips a second entry with the same id', () => {
    const result = validateLibrary(fileWith(good, { ...good, model: 'T-12 copy' }))
    expect(result.models).toHaveLength(1)
    expect(result.problems[0]).toContain('test-12')
  })

  it('names an entry by its position when it has no model or id', () => {
    const result = validateLibrary(fileWith(good, 42))
    expect(result.models).toHaveLength(1)
    expect(result.problems[0]).toContain('Entry 2')
  })
})

describe('reading a whole file', () => {
  it('gives one clear message, not a crash, for text that is not JSON', () => {
    const result = parseLibraryText('this is not { json')
    expect(result.models).toEqual([])
    expect(result.problems).toHaveLength(1)
    expect(result.problems[0]).toMatch(/JSON/)
  })

  it('gives one clear message for JSON with no speakers list', () => {
    const result = parseLibraryText('{"models": []}')
    expect(result.models).toEqual([])
    expect(result.problems).toHaveLength(1)
    expect(result.problems[0]).toContain('speakers')
  })

  it('reads a good file', () => {
    expect(parseLibraryText(JSON.stringify(fileWith(good))).models).toEqual([good])
  })
})

describe('adding imported models to the library', () => {
  const a = { ...good, id: 'a', model: 'A' } as SpeakerModel
  const b = { ...good, id: 'b', model: 'B' } as SpeakerModel

  it('adds new models after the existing ones', () => {
    expect(mergeLibrary([a], [b]).map((m) => m.id)).toEqual(['a', 'b'])
  })

  it('replaces a model with the same id, keeping its place', () => {
    const newA = { ...a, sensitivityDb: 99 }
    const merged = mergeLibrary([a, b], [newA])
    expect(merged.map((m) => m.id)).toEqual(['a', 'b'])
    expect(merged[0].sensitivityDb).toBe(99)
  })
})

describe('default power for a new speaker', () => {
  it('is 100 W', () => {
    expect(defaultPowerW({ ...good, powerContinuousW: 300 } as SpeakerModel)).toBe(100)
  })

  it('is the rating if the model is rated below 100 W', () => {
    expect(defaultPowerW({ ...good, powerContinuousW: 60 } as SpeakerModel)).toBe(60)
  })
})

describe('the broken example file in data/speakers.bad-example.json', () => {
  it('imports the one good entry and explains each of the three bad ones', () => {
    const result = validateLibrary(badExample)
    expect(result.models.map((m) => m.id)).toEqual(['good-fill'])
    expect(result.problems).toHaveLength(3)
    expect(result.problems[0]).toContain('LOUD-900')
    expect(result.problems[1]).toContain('powerContinuousW is missing')
    expect(result.problems[2]).toContain('TEXT-10')
  })
})
