import { describe, expect, it } from 'vitest'
import { COLOUR_STOPS, MAP_MAX_DB, MAP_MIN_DB, levelColour } from './soundMapColours'

describe('sound map colours', () => {
  it('uses each stop colour exactly at its level', () => {
    for (const s of COLOUR_STOPS) expect(levelColour(s.db)).toEqual(s.rgb)
  })

  it('uses the end colours outside the scale', () => {
    expect(levelColour(MAP_MIN_DB - 30)).toEqual(COLOUR_STOPS[0].rgb)
    expect(levelColour(MAP_MAX_DB + 30)).toEqual(COLOUR_STOPS[COLOUR_STOPS.length - 1].rgb)
    expect(levelColour(Number.NaN)).toEqual(COLOUR_STOPS[0].rgb)
  })

  it('blends between two stops', () => {
    const [lo, hi] = COLOUR_STOPS
    const mid = levelColour((lo.db + hi.db) / 2)
    mid.forEach((v, k) => {
      expect(v).toBeGreaterThanOrEqual(Math.min(lo.rgb[k], hi.rgb[k]))
      expect(v).toBeLessThanOrEqual(Math.max(lo.rgb[k], hi.rgb[k]))
    })
  })
})
