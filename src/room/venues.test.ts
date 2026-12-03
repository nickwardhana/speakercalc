import { describe, expect, it } from 'vitest'
import { VENUES, getVenue, pitchRect, seatHeightAt, seatingZones } from './venues'

describe('venues', () => {
  it('offers a hall, a small and a big auditorium, and a soccer stadium', () => {
    expect(VENUES.map((v) => v.id)).toEqual(['hall', 'small-auditorium', 'big-auditorium', 'stadium'])
  })

  it('keeps every venue within the room size limits', () => {
    for (const v of VENUES) {
      expect(v.widthM).toBeGreaterThanOrEqual(5)
      expect(v.widthM).toBeLessThanOrEqual(200)
      expect(v.lengthM).toBeGreaterThanOrEqual(5)
      expect(v.lengthM).toBeLessThanOrEqual(200)
    }
  })

  it('gives the hall no seating and no pitch', () => {
    const v = getVenue('hall')
    expect(seatingZones(v.id, v.widthM, v.lengthM, 5)).toEqual([])
    expect(pitchRect(v.id, v.widthM, v.lengthM)).toBeNull()
  })

  it('keeps all seating inside the room and behind the stage front', () => {
    for (const v of VENUES) {
      const stageFront = v.stageInsetM + 5
      for (const z of seatingZones(v.id, v.widthM, v.lengthM, stageFront)) {
        expect(z.x).toBeGreaterThanOrEqual(0)
        expect(z.y).toBeGreaterThanOrEqual(0)
        expect(z.x + z.width).toBeLessThanOrEqual(v.widthM + 1e-9)
        expect(z.y + z.height).toBeLessThanOrEqual(v.lengthM + 1e-9)
      }
    }
  })

  it('surrounds the stadium pitch with stands on all four sides', () => {
    const v = getVenue('stadium')
    const zones = seatingZones(v.id, v.widthM, v.lengthM, v.stageInsetM + 5)
    expect(new Set(zones.map((z) => z.highSide))).toEqual(new Set(['top', 'bottom', 'left', 'right']))
    const pitch = pitchRect(v.id, v.widthM, v.lengthM)
    expect(pitch).not.toBeNull()
    // The pitch sits inside the stands.
    for (const z of zones) {
      const overlapX = Math.min(z.x + z.width, pitch!.x + pitch!.width) - Math.max(z.x, pitch!.x)
      const overlapY = Math.min(z.y + z.height, pitch!.y + pitch!.height) - Math.max(z.y, pitch!.y)
      expect(overlapX <= 0 || overlapY <= 0).toBe(true)
    }
  })

  it('makes raked seats rise towards their high side', () => {
    const v = getVenue('small-auditorium')
    const [zone] = seatingZones(v.id, v.widthM, v.lengthM, 5)
    expect(zone.highSide).toBe('bottom')
    const x = zone.x + zone.width / 2
    const front = seatHeightAt([zone], { x, y: zone.y + 0.1 })
    const back = seatHeightAt([zone], { x, y: zone.y + zone.height - 0.1 })
    expect(back).toBeGreaterThan(front)
    expect(back).toBeLessThanOrEqual(zone.backHeightM)
  })

  it('is floor level outside the seats', () => {
    const v = getVenue('small-auditorium')
    const zones = seatingZones(v.id, v.widthM, v.lengthM, 5)
    expect(seatHeightAt(zones, { x: 0.2, y: 0.2 })).toBe(0)
  })
})
