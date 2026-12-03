import { describe, expect, it } from 'vitest'
import { beamEdges, directionOf, initialState, roomReducer, stageRect } from './room'
import { seatingZones } from './venues'
import { beamDirection, speakerYawRad, surfaceHeightAt, toScene } from './scene3d'
import { DEFAULT_SEATS, onProp, seatBlockSize, standingHeightOn, type Prop } from './props'

describe('3D view helpers', () => {
  it('has a 1 m high stage', () => {
    expect(initialState.room.stage.heightM).toBe(1)
  })

  it('stands things on the stage, including its front edge, and on the floor elsewhere', () => {
    const room = initialState.room
    expect(surfaceHeightAt(room, { x: 10, y: 2 })).toBe(1)
    expect(surfaceHeightAt(room, { x: 5, y: 5 })).toBe(1)
    expect(surfaceHeightAt(room, { x: 10, y: 12 })).toBe(0)
    expect(surfaceHeightAt(room, { x: 2, y: 2 })).toBe(0)
  })

  it('maps the plan y onto the scene z', () => {
    expect(toScene({ x: 3, y: 7 }, 2)).toEqual({ x: 3, y: 2, z: 7 })
  })

  it('turns a box so it faces the same way as the plan arrow', () => {
    for (const angle of [0, 30, 90, 180, 270]) {
      const yaw = speakerYawRad(angle)
      // three.js turns +z by yaw about y into (sin yaw, cos yaw) in (x, z).
      const facing = { x: Math.sin(yaw), z: Math.cos(yaw) }
      const plan = directionOf(angle)
      expect(facing.x).toBeCloseTo(plan.x, 10)
      expect(facing.z).toBeCloseTo(plan.y, 10)
    }
  })
})

describe('3D sound path directions', () => {
  it('points straight ahead the same way as the plan', () => {
    for (const angle of [0, 45, 180, 300]) {
      const d = beamDirection(angle, 0, 0)
      const plan = directionOf(angle)
      expect(d.x).toBeCloseTo(plan.x, 10)
      expect(d.y).toBeCloseTo(0, 10)
      expect(d.z).toBeCloseTo(plan.y, 10)
    }
  })

  it('matches the plan sound path edges when turned sideways', () => {
    const [left, right] = beamEdges(30, 90)
    const a = beamDirection(30, 45, 0)
    const b = beamDirection(30, -45, 0)
    expect(a.x).toBeCloseTo(left.x, 10)
    expect(a.z).toBeCloseTo(left.y, 10)
    expect(b.x).toBeCloseTo(right.x, 10)
    expect(b.z).toBeCloseTo(right.y, 10)
  })

  it('points straight up at 90° elevation and is always one unit long', () => {
    const up = beamDirection(120, 0, 90)
    expect(up.y).toBeCloseTo(1, 10)
    const d = beamDirection(77, 20, -15)
    expect(Math.hypot(d.x, d.y, d.z)).toBeCloseTo(1, 10)
  })
})

describe('standing in the seats', () => {
  it('stands a person on the seat row under them in a raked venue', () => {
    let state = roomReducer(initialState, { type: 'setVenue', venueId: 'small-auditorium' })
    const stage = stageRect(state.room)
    const [zone] = seatingZones(state.room.venueId, state.room.widthM, state.room.lengthM, stage.y + stage.height)
    const back = { x: zone.x + zone.width / 2, y: zone.y + zone.height - 0.2 }
    expect(surfaceHeightAt(state.room, back)).toBeGreaterThan(0)
    state = roomReducer(state, { type: 'setVenue', venueId: 'hall' })
    expect(surfaceHeightAt(state.room, { x: 10, y: 15 })).toBe(0)
  })
})

describe('stage risers', () => {
  const room = initialState.room
  const stage = stageRect(room)
  const riser = (over: Partial<Prop> = {}): Prop => ({
    id: 'obj-1',
    kind: 'riser',
    x: stage.x + stage.width / 2,
    y: stage.y + stage.height / 2,
    angleDeg: 0,
    widthM: 2,
    depthM: 1,
    tallM: 0.4,
    heightM: 0,
    ...over,
  })

  it('lifts anything standing on it by its height, on top of the stage', () => {
    const r = riser()
    expect(surfaceHeightAt(room, r, [r])).toBeCloseTo(room.stage.heightM + r.tallM, 9)
  })

  it('does nothing off its footprint, or for objects that are not risers', () => {
    const r = riser()
    const beside = { x: r.x + r.widthM, y: r.y }
    expect(surfaceHeightAt(room, beside, [r])).toBe(surfaceHeightAt(room, beside))
    expect(surfaceHeightAt(room, r, [{ ...r, kind: 'foh-box' }])).toBe(room.stage.heightM)
  })

  it('follows the way the riser is turned', () => {
    const r = riser({ angleDeg: 90 })
    // Turned a quarter turn, its 2 m width now runs down the room and its 1 m depth across.
    expect(onProp(r, { x: r.x, y: r.y + 0.9 })).toBe(true)
    expect(onProp(r, { x: r.x + 0.9, y: r.y })).toBe(false)
  })
})

describe('standing on seat rows', () => {
  const layout = { ...DEFAULT_SEATS, rows: 4, riseM: 0.3 }
  const block: Prop = {
    id: 'obj-1',
    kind: 'seat-rows',
    x: 10,
    y: 14,
    angleDeg: 180,
    ...seatBlockSize(layout),
    tallM: 0.9,
    heightM: 0,
    seats: layout,
  }
  // Facing the stage (180°), the front row is the one nearest the top wall.
  const rowCentre = (row: number) => ({ x: 10, y: 14 - block.depthM / 2 + (row + 0.5) * layout.rowSpacingM })

  it('puts the front row on the floor and each row behind it one rise higher', () => {
    for (let row = 0; row < layout.rows; row++) {
      expect(standingHeightOn(block, rowCentre(row))).toBeCloseTo(row * layout.riseM, 9)
    }
  })

  it('lifts a listener standing in the back row', () => {
    const room = initialState.room
    expect(surfaceHeightAt(room, rowCentre(3), [block])).toBeCloseTo(3 * layout.riseM, 9)
  })

  it('is nothing to stand on off the block', () => {
    expect(standingHeightOn(block, { x: 10, y: 14 + block.depthM })).toBeNull()
  })
})
