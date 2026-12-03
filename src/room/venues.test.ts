import { describe, expect, it } from 'vitest'
import {
  SEAT_AREA_M2,
  VENUES,
  arcCorners,
  estimatedSeats,
  getVenue,
  pitchRect,
  seatHeightAt,
  seatingArcs,
  seatingZones,
} from './venues'

describe('venues', () => {
  it('offers a hall, a small and a big auditorium, a convention centre and a soccer stadium', () => {
    expect(VENUES.map((v) => v.id)).toEqual([
      'hall',
      'small-auditorium',
      'big-auditorium',
      'convention-centre',
      'stadium',
    ])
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

describe("the convention centre (traced from Hillsong's published floor plans)", () => {
  const v = getVenue('convention-centre')
  const zones = seatingZones(v.id, v.widthM, v.lengthM, 5)
  const arcs = seatingArcs(v.id, v.widthM, v.lengthM)

  it('has flat level 1 floor seats in front of the platform', () => {
    const floor = zones.filter((z) => z.backHeightM === 0)
    expect(floor).toHaveLength(1)
    expect(floor[0].x + floor[0].width / 2).toBeCloseTo(v.widthM / 2, 6)
  })

  it('has level 2 side blocks rising towards each side wall', () => {
    const sides = zones.filter((z) => z.frontHeightM > 0)
    expect(sides.map((z) => z.highSide).sort()).toEqual(['left', 'right'])
  })

  it('has one curved level 2 section at the back, centred on the room and rising outwards', () => {
    expect(arcs).toHaveLength(1)
    const [arc] = arcs
    expect(arc.cx).toBeCloseTo(v.widthM / 2, 6)
    expect(arc.backHeightM).toBeGreaterThan(arc.frontHeightM)
    const near = seatHeightAt([], { x: arc.cx, y: arc.cy + arc.innerR + 0.1 }, arcs)
    const far = seatHeightAt([], { x: arc.cx, y: arc.cy + arc.outerR - 0.1 }, arcs)
    expect(far).toBeGreaterThan(near)
  })

  it('keeps the curved section inside the room', () => {
    for (const p of arcCorners(arcs[0])) {
      expect(p.x).toBeGreaterThanOrEqual(0)
      expect(p.x).toBeLessThanOrEqual(v.widthM)
      expect(p.y).toBeGreaterThanOrEqual(0)
      expect(p.y).toBeLessThanOrEqual(v.lengthM)
    }
  })

  it('holds about 2,200 seats, the listed Theatre Mode capacity', () => {
    // The plans have no scale; the size was set so the drawn seats match the 2,200-seat theatre mode within 15%.
    const seats = estimatedSeats(zones, arcs)
    expect(seats).toBeGreaterThan(2200 * 0.85)
    expect(seats).toBeLessThan(2200 * 1.15)
  })
})

describe('curved seating', () => {
  const arc = {
    cx: 10,
    cy: 0,
    innerR: 10,
    outerR: 20,
    fromDeg: -30,
    toDeg: 30,
    frontHeightM: 1,
    backHeightM: 5,
    rowDepthM: 1,
  }

  it('is floor level outside the arc', () => {
    expect(seatHeightAt([], { x: 10, y: 5 }, [arc])).toBe(0)
    expect(seatHeightAt([], { x: 10, y: 25 }, [arc])).toBe(0)
    // Straight down is 0°; 60° to the side is outside a ±30° arc.
    expect(seatHeightAt([], { x: 10 + 15 * Math.sin(Math.PI / 3), y: 15 * Math.cos(Math.PI / 3) }, [arc])).toBe(0)
  })

  it('reaches the back height in the back row', () => {
    expect(seatHeightAt([], { x: 10, y: 19.9 }, [arc])).toBeCloseTo(5, 10)
  })

  it('counts seats by the area of the arc', () => {
    const area = 0.5 * ((60 * Math.PI) / 180) * (20 ** 2 - 10 ** 2)
    expect(estimatedSeats([], [arc])).toBe(Math.round(area / SEAT_AREA_M2))
  })
})

describe('estimated seat count', () => {
  it('allows SEAT_AREA_M2 per seat, aisles included', () => {
    const zone = {
      x: 0,
      y: 0,
      width: 10,
      height: SEAT_AREA_M2 * 10,
      highSide: 'bottom' as const,
      frontHeightM: 0,
      backHeightM: 0,
      rowDepthM: 0.9,
    }
    expect(estimatedSeats([zone])).toBe(100)
  })
})

describe('wall looks in the 3D view (drawing only)', () => {
  it('gives every walled venue a look, and the open-air stadium none', () => {
    for (const v of VENUES) expect(v.walls === null).toBe(v.wallHeightM === null)
  })

  it('has a white hall, a dark grey big auditorium with lights washing the walls, and a black convention centre', () => {
    expect(getVenue('hall').walls).toEqual({ colour: '#ffffff', wallWash: false })
    expect(getVenue('big-auditorium').walls).toEqual({ colour: '#3a3d42', wallWash: true })
    expect(getVenue('convention-centre').walls).toEqual({ colour: '#0b0b0c', wallWash: false })
  })
})
