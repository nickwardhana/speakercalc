import { describe, expect, it } from 'vitest'
import { directionOf, initialState } from './room'
import { speakerYawRad, surfaceHeightAt, toScene } from './scene3d'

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
