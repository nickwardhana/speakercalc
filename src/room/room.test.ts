import { describe, expect, it } from 'vitest'
import {
  type Action,
  type RoomState,
  DEFAULT_COVERAGE_DEG,
  angleTowards,
  beamEdges,
  directionOf,
  inBeam,
  DEFAULT_SPEAKER_HEIGHT_M,
  DEFAULT_FOLDBACK_HEIGHT_M,
  MAX_HEIGHT_M,
  speakerLabel,
  STAGE_LIMITS,
  initialState,
  listenerLabel,
  roomReducer,
  stageRect,
} from './room'
import type { SpeakerModel } from '../speakers/library'
import { getVenue } from './venues'
import { DEFAULT_SEATS, propLabel, seatBlockSize, seatCount } from './props'

/** A made-up model for room tests. Its figures don't matter here. */
const TEST_MODEL: SpeakerModel = {
  id: 'test-model',
  manufacturer: 'Test Audio',
  model: 'T-12',
  description: 'test box',
  sensitivityDb: 97,
  powerContinuousW: 300,
  maxSplDb: 122,
  impedanceOhms: 8,
  coverageHorizontalDeg: 90,
  coverageVerticalDeg: 60,
}

const SMALL_MODEL: SpeakerModel = { ...TEST_MODEL, id: 'small-model', model: 'S-4', powerContinuousW: 60 }

/**
 * Milestone 2 tests for the room state. These are plain geometry rules
 * (walls, sizes, ids), so the numbers are typed in here, like
 * geometry.test.ts. Acoustics answers still come only from
 * hand-calculations.json.
 */

function run(...actions: Action[]): RoomState {
  return actions.reduce(roomReducer, initialState)
}

function only(state: RoomState) {
  expect(state.speakers).toHaveLength(1)
  return state.speakers[0]
}

describe('the starting room', () => {
  it('is 20 m by 20 m with no speakers', () => {
    expect(initialState.room.widthM).toBe(20)
    expect(initialState.room.lengthM).toBe(20)
    expect(initialState.speakers).toEqual([])
    expect(initialState.selectedId).toBeNull()
  })

  it('has a 10 m wide, 5 m deep stage centred on the top wall', () => {
    expect(stageRect(initialState.room)).toEqual({ x: 5, y: 0, width: 10, height: 5 })
  })

  it('shrinks the stage to fit a room narrower or shorter than it', () => {
    const state = run({ type: 'resizeRoom', widthM: 8, lengthM: 5 })
    expect(stageRect(state.room)).toEqual({ x: 0, y: 0, width: 8, height: 5 })
  })
})

describe('adding speakers', () => {
  it('puts the first two mains at the front corners of the stage, facing the audience', () => {
    const state = run(
      { type: 'addSpeaker', role: 'main', model: TEST_MODEL },
      { type: 'addSpeaker', role: 'main', model: TEST_MODEL },
    )
    const [left, right] = state.speakers
    expect(left).toMatchObject({ x: 5, y: 5, angleDeg: 0, role: 'main' })
    expect(right).toMatchObject({ x: 15, y: 5, angleDeg: 0, role: 'main' })
  })

  it('puts a delay speaker inside the room, in front of the stage', () => {
    const s = only(run({ type: 'addSpeaker', role: 'delay', model: TEST_MODEL }))
    expect(s.role).toBe('delay')
    expect(s.x).toBeGreaterThanOrEqual(0)
    expect(s.x).toBeLessThanOrEqual(20)
    expect(s.y).toBeGreaterThan(5)
    expect(s.y).toBeLessThanOrEqual(20)
  })

  it('selects the speaker it just added', () => {
    const state = run({ type: 'addSpeaker', role: 'delay', model: TEST_MODEL })
    expect(state.selectedId).toBe(only(state).id)
  })

  it('never reuses an id, even after a remove', () => {
    let state = run(
      { type: 'addSpeaker', role: 'main', model: TEST_MODEL },
      { type: 'addSpeaker', role: 'main', model: TEST_MODEL },
    )
    const firstId = state.speakers[0].id
    state = roomReducer(state, { type: 'removeSpeaker', id: firstId })
    state = roomReducer(state, { type: 'addSpeaker', role: 'main', model: TEST_MODEL })
    const ids = state.speakers.map((s) => s.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids).not.toContain(firstId)
  })
})

describe('moving speakers', () => {
  function withOne(): RoomState {
    return run({ type: 'addSpeaker', role: 'delay', model: TEST_MODEL })
  }

  it('moves to a point inside the room unchanged', () => {
    const start = withOne()
    const id = only(start).id
    const s = only(roomReducer(start, { type: 'moveSpeaker', id, x: 12.5, y: 7.25 }))
    expect(s).toMatchObject({ x: 12.5, y: 7.25 })
  })

  it('stops at the wall when dragged outside the room', () => {
    const start = withOne()
    const id = only(start).id
    expect(only(roomReducer(start, { type: 'moveSpeaker', id, x: 25, y: -3 }))).toMatchObject({ x: 20, y: 0 })
    expect(only(roomReducer(start, { type: 'moveSpeaker', id, x: -1, y: 30 }))).toMatchObject({ x: 0, y: 20 })
  })

  it('nudges by a small step, and a nudge also stops at the wall', () => {
    let state = withOne()
    const id = only(state).id
    state = roomReducer(state, { type: 'moveSpeaker', id, x: 10, y: 19.95 })
    state = roomReducer(state, { type: 'nudgeSpeaker', id, dx: 0.1, dy: 0.1 })
    const s = only(state)
    expect(s.x).toBeCloseTo(10.1, 6)
    expect(s.y).toBe(20)
  })

  it('leaves the other speakers where they are', () => {
    let state = run(
      { type: 'addSpeaker', role: 'main', model: TEST_MODEL },
      { type: 'addSpeaker', role: 'main', model: TEST_MODEL },
    )
    const [a, b] = state.speakers
    state = roomReducer(state, { type: 'moveSpeaker', id: a.id, x: 2, y: 2 })
    expect(state.speakers[1]).toEqual(b)
  })
})

describe('angle and role', () => {
  it('keeps the angle between 0 and 360 degrees', () => {
    const start = run({ type: 'addSpeaker', role: 'main', model: TEST_MODEL })
    const id = only(start).id
    expect(only(roomReducer(start, { type: 'setAngle', id, angleDeg: 370 })).angleDeg).toBe(10)
    expect(only(roomReducer(start, { type: 'setAngle', id, angleDeg: -90 })).angleDeg).toBe(270)
    expect(only(roomReducer(start, { type: 'setAngle', id, angleDeg: 45 })).angleDeg).toBe(45)
  })

  it('changes a speaker between main and delay', () => {
    const start = run({ type: 'addSpeaker', role: 'main', model: TEST_MODEL })
    const id = only(start).id
    expect(only(roomReducer(start, { type: 'setRole', id, role: 'delay' })).role).toBe('delay')
  })
})

describe('removing speakers', () => {
  it('removes only the one asked for', () => {
    let state = run(
      { type: 'addSpeaker', role: 'main', model: TEST_MODEL },
      { type: 'addSpeaker', role: 'delay', model: TEST_MODEL },
    )
    const [main, delay] = state.speakers
    state = roomReducer(state, { type: 'removeSpeaker', id: main.id })
    expect(state.speakers).toEqual([delay])
  })

  it('clears the selection when the selected speaker is removed', () => {
    let state = run({ type: 'addSpeaker', role: 'main', model: TEST_MODEL })
    state = roomReducer(state, { type: 'removeSpeaker', id: only(state).id })
    expect(state.selectedId).toBeNull()
  })
})

describe('resizing the room', () => {
  it('pulls speakers that end up outside back to the new walls', () => {
    let state = run({ type: 'addSpeaker', role: 'delay', model: TEST_MODEL })
    const id = only(state).id
    state = roomReducer(state, { type: 'moveSpeaker', id, x: 15, y: 18 })
    state = roomReducer(state, { type: 'resizeRoom', widthM: 10, lengthM: 12 })
    expect(only(state)).toMatchObject({ x: 10, y: 12 })
  })

  it.each([
    ['0 m wide', 0, 20],
    ['below 5 m', 4.9, 20],
    // The user raised the largest room from 100 m to 200 m so a stadium fits.
    ['above 200 m', 20, 200.1],
    ['not a number', Number.NaN, 20],
  ])('rejects a size %s, keeps the old room and shows a message', (_label, widthM, lengthM) => {
    const state = run({ type: 'resizeRoom', widthM, lengthM })
    expect(state.room).toEqual(initialState.room)
    expect(state.error).toBeTruthy()
  })

  it('clears the message after a good size', () => {
    const state = run({ type: 'resizeRoom', widthM: 0, lengthM: 20 }, { type: 'resizeRoom', widthM: 30, lengthM: 25 })
    expect(state.error).toBeNull()
    expect(state.room).toMatchObject({ widthM: 30, lengthM: 25 })
  })

  it('accepts the limits themselves, 5 m and 200 m', () => {
    const state = run({ type: 'resizeRoom', widthM: 5, lengthM: 200 })
    expect(state.error).toBeNull()
    expect(state.room).toMatchObject({ widthM: 5, lengthM: 200 })
  })
})

describe('sound path view', () => {
  it('starts every new speaker on "show sound path"', () => {
    const state = run(
      { type: 'addSpeaker', role: 'main', model: TEST_MODEL },
      { type: 'addSpeaker', role: 'delay', model: TEST_MODEL },
    )
    expect(state.speakers.map((s) => s.view)).toEqual(['path', 'path'])
  })

  it('switches only the chosen speaker to plain, and back', () => {
    let state = run(
      { type: 'addSpeaker', role: 'main', model: TEST_MODEL },
      { type: 'addSpeaker', role: 'main', model: TEST_MODEL },
    )
    const [a, b] = state.speakers
    state = roomReducer(state, { type: 'setView', id: a.id, view: 'plain' })
    expect(state.speakers.map((s) => s.view)).toEqual(['plain', 'path'])
    state = roomReducer(state, { type: 'setView', id: a.id, view: 'path' })
    expect(state.speakers[0].view).toBe('path')
    expect(state.speakers[1]).toEqual(b)
  })

  it('uses a 90 degree beam until speaker models arrive', () => {
    expect(DEFAULT_COVERAGE_DEG).toBe(90)
  })
})

describe('beam directions', () => {
  function expectPoint(actual: { x: number; y: number }, x: number, y: number) {
    expect(actual.x).toBeCloseTo(x, 6)
    expect(actual.y).toBeCloseTo(y, 6)
  }

  it('faces straight down the room at 0 degrees', () => {
    expectPoint(directionOf(0), 0, 1)
  })

  it('turns clockwise as seen from above: 90 degrees faces the left wall', () => {
    expectPoint(directionOf(90), -1, 0)
    expectPoint(directionOf(180), 0, -1)
    expectPoint(directionOf(270), 1, 0)
  })

  it('puts the edges of a 90 degree beam 45 degrees either side of the aim', () => {
    const [first, second] = beamEdges(0, 90)
    expectPoint(first, Math.SQRT1_2, Math.SQRT1_2)
    expectPoint(second, -Math.SQRT1_2, Math.SQRT1_2)
  })

  it('meets both edges behind the speaker for a 360 degree beam', () => {
    const [first, second] = beamEdges(0, 360)
    expectPoint(first, 0, -1)
    expectPoint(second, 0, -1)
  })
})

describe('turning a speaker to face a point', () => {
  const at = { x: 10, y: 10 }

  it('gives 0 degrees for a point straight down the room', () => {
    expect(angleTowards(at, { x: 10, y: 15 })).toBeCloseTo(0, 6)
  })

  it('gives 90 degrees for a point towards the left wall (clockwise from above)', () => {
    expect(angleTowards(at, { x: 4, y: 10 })).toBeCloseTo(90, 6)
  })

  it('gives 180 degrees for a point back towards the stage', () => {
    expect(angleTowards(at, { x: 10, y: 2 })).toBeCloseTo(180, 6)
  })

  it('gives 270 degrees for a point towards the right wall, never a negative angle', () => {
    expect(angleTowards(at, { x: 18, y: 10 })).toBeCloseTo(270, 6)
  })

  it('gives 45 degrees for a point down and to the left', () => {
    expect(angleTowards(at, { x: 7, y: 13 })).toBeCloseTo(45, 6)
  })

  it('agrees with directionOf, so the arrow points at the mouse', () => {
    const target = { x: 13.2, y: 4.7 }
    const d = directionOf(angleTowards(at, target))
    const len = Math.hypot(target.x - at.x, target.y - at.y)
    expect(d.x).toBeCloseTo((target.x - at.x) / len, 6)
    expect(d.y).toBeCloseTo((target.y - at.y) / len, 6)
  })

  it('keeps the current angle when the point is on the speaker itself', () => {
    expect(angleTowards(at, at, 30)).toBe(30)
  })
})

describe('model and power', () => {
  it('gives a new speaker the chosen model and its default power', () => {
    const big = only(run({ type: 'addSpeaker', role: 'main', model: TEST_MODEL }))
    expect(big).toMatchObject({ modelId: 'test-model', powerW: 100 })
    const small = only(run({ type: 'addSpeaker', role: 'delay', model: SMALL_MODEL }))
    expect(small).toMatchObject({ modelId: 'small-model', powerW: 60 })
  })

  it('sets the power of one speaker', () => {
    const start = run({ type: 'addSpeaker', role: 'main', model: TEST_MODEL })
    const id = only(start).id
    expect(only(roomReducer(start, { type: 'setPower', id, powerW: 250 })).powerW).toBe(250)
  })

  it('allows power above the rating (the screen flags it)', () => {
    const start = run({ type: 'addSpeaker', role: 'main', model: TEST_MODEL })
    const id = only(start).id
    expect(only(roomReducer(start, { type: 'setPower', id, powerW: 500 })).powerW).toBe(500)
  })

  it.each([0, -50, Number.NaN])('refuses %s W, keeps the old power and shows a message (CLAUDE.md)', (powerW) => {
    const start = run({ type: 'addSpeaker', role: 'main', model: TEST_MODEL })
    const id = only(start).id
    const state = roomReducer(start, { type: 'setPower', id, powerW })
    expect(only(state).powerW).toBe(100)
    expect(state.error).toBeTruthy()
  })

  it('changes the model and keeps the power', () => {
    let state = run({ type: 'addSpeaker', role: 'main', model: TEST_MODEL })
    const id = only(state).id
    state = roomReducer(state, { type: 'setPower', id, powerW: 250 })
    state = roomReducer(state, { type: 'setModel', id, modelId: 'small-model' })
    expect(only(state)).toMatchObject({ modelId: 'small-model', powerW: 250 })
  })
})

describe('listeners (people in the room)', () => {
  it('starts with no listeners', () => {
    expect(initialState.listeners).toEqual([])
  })

  it('adds a listener in the audience area, selected, with its own id', () => {
    const state = run({ type: 'addListener' })
    expect(state.listeners).toHaveLength(1)
    const l = state.listeners[0]
    expect(state.selectedId).toBe(l.id)
    // In front of the stage and inside the room.
    expect(l.y).toBeGreaterThan(stageRect(state.room).height)
    expect(l.y).toBeLessThanOrEqual(20)
  })

  it('never shares an id with a speaker', () => {
    const state = run({ type: 'addSpeaker', role: 'main', model: TEST_MODEL }, { type: 'addListener' })
    expect(state.listeners[0].id).not.toBe(state.speakers[0].id)
  })

  it('puts a second listener somewhere else', () => {
    const [a, b] = run({ type: 'addListener' }, { type: 'addListener' }).listeners
    expect(a.x !== b.x || a.y !== b.y).toBe(true)
  })

  it('labels listeners in the order they were added', () => {
    const state = run({ type: 'addListener' }, { type: 'addListener' })
    expect(listenerLabel(state.listeners, state.listeners[1].id)).toBe('Listener 2')
  })

  it('moves a listener and stops it at the walls', () => {
    let state = run({ type: 'addListener' })
    const id = state.listeners[0].id
    state = roomReducer(state, { type: 'moveListener', id, x: 4, y: 12 })
    expect(state.listeners[0]).toMatchObject({ x: 4, y: 12 })
    state = roomReducer(state, { type: 'moveListener', id, x: -3, y: 50 })
    expect(state.listeners[0]).toMatchObject({ x: 0, y: 20 })
  })

  it('nudges a listener', () => {
    let state = run({ type: 'addListener' }, { type: 'moveListener', id: 'lst-1', x: 4, y: 12 })
    state = roomReducer(state, { type: 'nudgeListener', id: 'lst-1', dx: 1, dy: -2 })
    expect(state.listeners[0]).toMatchObject({ x: 5, y: 10 })
  })

  it('removes a listener and clears the selection', () => {
    let state = run({ type: 'addListener' })
    state = roomReducer(state, { type: 'removeListener', id: state.listeners[0].id })
    expect(state.listeners).toEqual([])
    expect(state.selectedId).toBeNull()
  })

  it('keeps listeners inside a smaller room', () => {
    let state = run({ type: 'addListener' }, { type: 'moveListener', id: 'lst-1', x: 18, y: 18 })
    state = roomReducer(state, { type: 'resizeRoom', widthM: 10, lengthM: 10 })
    expect(state.listeners[0]).toMatchObject({ x: 10, y: 10 })
  })
})

describe('is a point inside a speaker sound path', () => {
  const at = { x: 10, y: 5 }

  it('is inside straight ahead', () => {
    expect(inBeam(at, 0, 90, { x: 10, y: 15 })).toBe(true)
  })

  it('is outside behind the speaker', () => {
    expect(inBeam(at, 0, 90, { x: 10, y: 1 })).toBe(false)
  })

  it('is inside just within the edge and outside just beyond it', () => {
    // 90° wide, so the edges are 45° either side of straight ahead.
    expect(inBeam(at, 0, 90, { x: 10 - 9.9, y: 15 })).toBe(true)
    expect(inBeam(at, 0, 90, { x: 10 - 10.1, y: 15 })).toBe(false)
  })

  it('follows the speaker angle', () => {
    // 90° faces the left wall.
    expect(inBeam(at, 90, 60, { x: 2, y: 5 })).toBe(true)
    expect(inBeam(at, 90, 60, { x: 18, y: 5 })).toBe(false)
  })

  it('covers everything for a 360° speaker, and the speaker spot itself', () => {
    expect(inBeam(at, 0, 360, { x: 10, y: 1 })).toBe(true)
    expect(inBeam(at, 0, 90, at)).toBe(true)
  })
})

describe('foldback speakers (stage monitors)', () => {
  it('puts a foldback on the stage, facing back at the performers', () => {
    const s = only(run({ type: 'addSpeaker', role: 'foldback', model: TEST_MODEL }))
    const stage = stageRect(initialState.room)
    expect(s.role).toBe('foldback')
    expect(s.angleDeg).toBe(180)
    expect(s.x).toBeGreaterThanOrEqual(stage.x)
    expect(s.x).toBeLessThanOrEqual(stage.x + stage.width)
    expect(s.y).toBeGreaterThan(0)
    expect(s.y).toBeLessThanOrEqual(stage.height)
  })

  it('spreads several foldbacks across the stage', () => {
    const state = run(
      { type: 'addSpeaker', role: 'foldback', model: TEST_MODEL },
      { type: 'addSpeaker', role: 'foldback', model: TEST_MODEL },
    )
    expect(state.speakers[0].x).not.toBe(state.speakers[1].x)
  })

  it('is labelled Foldback 1, 2 and so on', () => {
    const state = run(
      { type: 'addSpeaker', role: 'main', model: TEST_MODEL },
      { type: 'addSpeaker', role: 'foldback', model: TEST_MODEL },
    )
    expect(speakerLabel(state.speakers, state.speakers[1].id)).toBe('Foldback 1')
  })
})

describe('editing the stage', () => {
  it('changes the width, depth and height', () => {
    const state = run({ type: 'setStage', widthM: 12, depthM: 6, heightM: 1.5 })
    expect(state.room.stage).toEqual({ widthM: 12, depthM: 6, heightM: 1.5 })
    expect(stageRect(state.room)).toEqual({ x: 4, y: 0, width: 12, height: 6 })
    expect(state.error).toBeNull()
  })

  it('changes one size and keeps the others', () => {
    const state = run({ type: 'setStage', heightM: 0.6 })
    expect(state.room.stage).toEqual({ widthM: 10, depthM: 5, heightM: 0.6 })
  })

  it('allows a stage with no height (a floor-level area)', () => {
    expect(run({ type: 'setStage', heightM: 0 }).room.stage.heightM).toBe(0)
  })

  it.each([
    ['widthM', STAGE_LIMITS.minM - 0.1],
    ['depthM', STAGE_LIMITS.minM - 0.1],
    ['widthM', 101],
    ['heightM', -0.5],
    ['heightM', STAGE_LIMITS.maxHeightM + 0.1],
    ['widthM', Number.NaN],
  ])('refuses %s = %s with a message and keeps the old stage', (field, value) => {
    const state = run({ type: 'setStage', [field]: value })
    expect(state.room.stage).toEqual(initialState.room.stage)
    expect(state.error).toMatch(/stage/i)
  })
})

describe('removing whatever is selected', () => {
  it('removes the selected speaker', () => {
    const state = run(
      { type: 'addSpeaker', role: 'main', model: TEST_MODEL },
      { type: 'addSpeaker', role: 'delay', model: TEST_MODEL },
      { type: 'removeSelected' },
    )
    expect(state.speakers.map((s) => s.role)).toEqual(['main'])
    expect(state.selectedId).toBeNull()
  })

  it('removes the selected listener', () => {
    const state = run(
      { type: 'addSpeaker', role: 'main', model: TEST_MODEL },
      { type: 'addListener' },
      { type: 'removeSelected' },
    )
    expect(state.listeners).toEqual([])
    expect(state.speakers).toHaveLength(1)
  })

  it('does nothing when nothing is selected', () => {
    const before = run({ type: 'addSpeaker', role: 'main', model: TEST_MODEL }, { type: 'select', id: null })
    expect(roomReducer(before, { type: 'removeSelected' })).toEqual(before)
  })
})

describe('height above the floor or stage (drawing only)', () => {
  it('starts a speaker on a 2 m stand, a foldback on the stage floor, and a listener standing on the floor', () => {
    const state = run(
      { type: 'addSpeaker', role: 'main', model: TEST_MODEL },
      { type: 'addSpeaker', role: 'foldback', model: TEST_MODEL },
      { type: 'addListener' },
    )
    expect(state.speakers[0].heightM).toBe(DEFAULT_SPEAKER_HEIGHT_M)
    expect(state.speakers[1].heightM).toBe(DEFAULT_FOLDBACK_HEIGHT_M)
    expect(state.listeners[0].heightM).toBe(0)
  })

  it('changes the height of a speaker or a listener', () => {
    let state = run({ type: 'addSpeaker', role: 'main', model: TEST_MODEL }, { type: 'addListener' })
    state = roomReducer(state, { type: 'setHeight', id: state.speakers[0].id, heightM: 4.5 })
    state = roomReducer(state, { type: 'setHeight', id: state.listeners[0].id, heightM: 1 })
    expect(state.speakers[0].heightM).toBe(4.5)
    expect(state.listeners[0].heightM).toBe(1)
  })

  it('keeps the height between the floor and the ceiling', () => {
    let state = run({ type: 'addSpeaker', role: 'main', model: TEST_MODEL })
    const id = state.speakers[0].id
    state = roomReducer(state, { type: 'setHeight', id, heightM: -2 })
    expect(state.speakers[0].heightM).toBe(0)
    state = roomReducer(state, { type: 'setHeight', id, heightM: 50 })
    expect(state.speakers[0].heightM).toBe(MAX_HEIGHT_M)
  })

  it('refuses a height that is not a number and keeps the old one', () => {
    let state = run({ type: 'addSpeaker', role: 'main', model: TEST_MODEL })
    state = roomReducer(state, { type: 'setHeight', id: state.speakers[0].id, heightM: Number.NaN })
    expect(state.speakers[0].heightM).toBe(DEFAULT_SPEAKER_HEIGHT_M)
    expect(state.error).toMatch(/height/i)
  })
})

describe('choosing a venue', () => {
  it('starts in the hall', () => {
    expect(initialState.room.venueId).toBe('hall')
  })

  it('changes the room size to the venue and keeps the stage size', () => {
    const state = run({ type: 'setStage', widthM: 12, heightM: 1.5 }, { type: 'setVenue', venueId: 'big-auditorium' })
    const venue = getVenue('big-auditorium')
    expect(state.room).toMatchObject({ venueId: 'big-auditorium', widthM: venue.widthM, lengthM: venue.lengthM })
    expect(state.room.stage).toMatchObject({ widthM: 12, heightM: 1.5 })
  })

  it('puts the stadium stage at the end of the pitch, in front of the stands', () => {
    const state = run({ type: 'setVenue', venueId: 'stadium' })
    const stage = stageRect(state.room)
    expect(stage.y).toBe(getVenue('stadium').stageInsetM)
    expect(stage.y).toBeGreaterThan(0)
  })

  it('keeps speakers and listeners in the same place relative to the stage', () => {
    let state = run({ type: 'addSpeaker', role: 'main', model: TEST_MODEL }, { type: 'addListener' })
    const before = stageRect(state.room)
    const s0 = state.speakers[0]
    const l0 = state.listeners[0]
    state = roomReducer(state, { type: 'setVenue', venueId: 'stadium' })
    const after = stageRect(state.room)
    const frontBefore = before.y + before.height
    const frontAfter = after.y + after.height
    const centreBefore = before.x + before.width / 2
    const centreAfter = after.x + after.width / 2
    expect(state.speakers[0].x - centreAfter).toBeCloseTo(s0.x - centreBefore, 10)
    expect(state.speakers[0].y - frontAfter).toBeCloseTo(s0.y - frontBefore, 10)
    expect(state.listeners[0].x - centreAfter).toBeCloseTo(l0.x - centreBefore, 10)
    // Model, power and angle are kept.
    expect(state.speakers[0]).toMatchObject({ modelId: s0.modelId, powerW: s0.powerW, angleDeg: s0.angleDeg })
  })

  it('pulls things back inside a smaller venue', () => {
    let state = run({ type: 'setVenue', venueId: 'stadium' }, { type: 'addListener' })
    state = roomReducer(state, { type: 'moveListener', id: state.listeners[0].id, x: 110, y: 150 })
    state = roomReducer(state, { type: 'setVenue', venueId: 'hall' })
    const l = state.listeners[0]
    expect(l.x).toBeLessThanOrEqual(state.room.widthM)
    expect(l.y).toBeLessThanOrEqual(state.room.lengthM)
  })

  it('places a new main at the front corner of a stage set back from the wall', () => {
    const state = run({ type: 'setVenue', venueId: 'stadium' }, { type: 'addSpeaker', role: 'main', model: TEST_MODEL })
    const stage = stageRect(state.room)
    expect(only(state)).toMatchObject({ x: stage.x, y: stage.y + stage.height })
  })

  it('lets a speaker go up to 30 m, for delay towers', () => {
    let state = run({ type: 'addSpeaker', role: 'delay', model: TEST_MODEL })
    state = roomReducer(state, { type: 'setHeight', id: state.speakers[0].id, heightM: 25 })
    expect(state.speakers[0].heightM).toBe(25)
    expect(MAX_HEIGHT_M).toBe(30)
  })
})

describe('flown speakers (hung from the roof)', () => {
  it('hangs a flown speaker up high, with the same role rules as any speaker', () => {
    const s = only(run({ type: 'addSpeaker', role: 'main', model: TEST_MODEL, mount: 'flown' }))
    expect(s.mount).toBe('flown')
    expect(s.role).toBe('main')
    expect(s.heightM).toBeGreaterThan(DEFAULT_SPEAKER_HEIGHT_M)
    expect(s.heightM).toBeLessThan(8)
  })

  it('puts other speakers on a stand by default', () => {
    expect(only(run({ type: 'addSpeaker', role: 'delay', model: TEST_MODEL })).mount).toBe('stand')
  })
})

describe('objects in the room (drawing only)', () => {
  it('puts instruments on the stage', () => {
    for (const kind of ['drums', 'keyboard', 'guitar-amp', 'bass-amp', 'mic-stand'] as const) {
      const state = run({ type: 'addProp', kind })
      const p = state.props[0]
      const stage = stageRect(state.room)
      expect(p.kind).toBe(kind)
      expect(p.x).toBeGreaterThanOrEqual(stage.x)
      expect(p.x).toBeLessThanOrEqual(stage.x + stage.width)
      expect(p.y).toBeGreaterThanOrEqual(stage.y)
      expect(p.y).toBeLessThanOrEqual(stage.y + stage.height)
      expect(state.selectedId).toBe(p.id)
    }
  })

  it('puts the FOH box and desk two thirds of the way from the stage to the back wall', () => {
    const state = run({ type: 'addProp', kind: 'foh-box' }, { type: 'addProp', kind: 'foh-desk' })
    const stage = stageRect(state.room)
    const front = stage.y + stage.height
    const expectedY = front + ((state.room.lengthM - front) * 2) / 3
    expect(state.props[0]).toMatchObject({ x: state.room.widthM / 2, y: expectedY })
    // The desk sits on top of the box.
    expect(state.props[1]).toMatchObject({ x: state.props[0].x, y: state.props[0].y, heightM: state.props[0].tallM })
  })

  it('gives every object a size', () => {
    const p = run({ type: 'addProp', kind: 'screen' }).props[0]
    expect(p.widthM).toBeGreaterThan(0)
    expect(p.depthM).toBeGreaterThan(0)
    expect(p.tallM).toBeGreaterThan(0)
  })

  it('never shares an id with a speaker or listener', () => {
    const state = run(
      { type: 'addSpeaker', role: 'main', model: TEST_MODEL },
      { type: 'addListener' },
      { type: 'addProp', kind: 'curtain' },
    )
    const ids = [...state.speakers, ...state.listeners, ...state.props].map((x) => x.id)
    expect(new Set(ids).size).toBe(3)
  })

  it('moves, turns, lifts and removes an object', () => {
    let state = run({ type: 'addProp', kind: 'screen' })
    const id = state.props[0].id
    state = roomReducer(state, { type: 'moveProp', id, x: 3, y: 50 })
    expect(state.props[0]).toMatchObject({ x: 3, y: 20 })
    state = roomReducer(state, { type: 'setAngle', id, angleDeg: -90 })
    expect(state.props[0].angleDeg).toBe(270)
    state = roomReducer(state, { type: 'setHeight', id, heightM: 4 })
    expect(state.props[0].heightM).toBe(4)
    state = roomReducer(state, { type: 'removeSelected' })
    expect(state.props).toEqual([])
  })

  it('changes an object size and refuses a bad one', () => {
    let state = run({ type: 'addProp', kind: 'curtain' })
    const id = state.props[0].id
    state = roomReducer(state, { type: 'setPropSize', id, widthM: 12, tallM: 7 })
    expect(state.props[0]).toMatchObject({ widthM: 12, tallM: 7 })
    const before = state.props[0]
    state = roomReducer(state, { type: 'setPropSize', id, widthM: 0 })
    expect(state.props[0]).toEqual(before)
    expect(state.error).toMatch(/size/i)
  })

  it('keeps objects inside a smaller room and moves them with the stage when the venue changes', () => {
    let state = run({ type: 'addProp', kind: 'drums' })
    const before = state.props[0]
    state = roomReducer(state, { type: 'setVenue', venueId: 'stadium' })
    const stage = stageRect(state.room)
    expect(state.props[0].y).toBeGreaterThan(before.y)
    expect(state.props[0].y).toBeLessThanOrEqual(stage.y + stage.height)
  })
})

describe('changing how a speaker is held up', () => {
  it('switches a speaker between a stand and flown', () => {
    let state = run({ type: 'addSpeaker', role: 'main', model: TEST_MODEL })
    const id = state.speakers[0].id
    state = roomReducer(state, { type: 'setMount', id, mount: 'flown' })
    expect(state.speakers[0].mount).toBe('flown')
  })
})

describe('object labels', () => {
  it('numbers objects by kind', () => {
    const state = run(
      { type: 'addProp', kind: 'curtain' },
      { type: 'addProp', kind: 'drums' },
      { type: 'addProp', kind: 'curtain' },
    )
    expect(propLabel(state.props, state.props[2].id)).toBe('Curtain 2')
  })
})

describe('placing at a clicked spot', () => {
  const spot = { x: 4, y: 12 }

  it('puts a speaker, listener or object where the user clicked', () => {
    const state = run(
      { type: 'addSpeaker', role: 'delay', model: TEST_MODEL, at: spot },
      { type: 'addListener', at: spot },
      { type: 'addProp', kind: 'drums', at: spot },
    )
    expect(state.speakers[0]).toMatchObject(spot)
    expect(state.listeners[0]).toMatchObject(spot)
    expect(state.props[0]).toMatchObject(spot)
  })

  it('keeps a click outside the room inside the walls', () => {
    const state = run({ type: 'addListener', at: { x: -5, y: 500 } })
    expect(state.listeners[0]).toMatchObject({ x: 0, y: state.room.lengthM })
  })

  it('puts a FOH desk on a FOH box only when clicked on that box', () => {
    const box = run({ type: 'addProp', kind: 'foh-box', at: spot })
    const onBox = roomReducer(box, { type: 'addProp', kind: 'foh-desk', at: { x: spot.x + 0.5, y: spot.y } })
    const boxProp = onBox.props[0]
    expect(onBox.props[1].heightM).toBe(boxProp.heightM + boxProp.tallM)
    expect(onBox.props[1]).toMatchObject({ x: spot.x + 0.5, y: spot.y })
    const away = roomReducer(box, { type: 'addProp', kind: 'foh-desk', at: { x: 15, y: 18 } })
    expect(away.props[1].heightM).toBe(0)
  })
})

describe('seat rows (drawing only)', () => {
  const add = (): RoomState => run({ type: 'addProp', kind: 'seat-rows' })

  it('starts with the default layout, facing the stage, in front of the stage', () => {
    const state = add()
    const block = state.props[0]
    expect(block.seats).toEqual(DEFAULT_SEATS)
    expect(block.angleDeg).toBe(180)
    expect({ widthM: block.widthM, depthM: block.depthM }).toEqual(seatBlockSize(DEFAULT_SEATS))
    const stage = stageRect(state.room)
    expect(block.y - block.depthM / 2).toBeGreaterThan(stage.y + stage.height)
  })

  it('changes the footprint when rows or seats change', () => {
    const state = roomReducer(add(), { type: 'setSeats', id: 'obj-1', rows: 4, perRow: 12 })
    const block = state.props[0]
    expect(seatCount(block.seats!)).toBe(4 * 12)
    expect({ widthM: block.widthM, depthM: block.depthM }).toEqual(seatBlockSize(block.seats!))
  })

  it('refuses a bad layout with a message and keeps the old one', () => {
    for (const bad of [{ rows: 0 }, { rows: 2.5 }, { perRow: 201 }, { rowSpacingM: 0.1 }, { riseM: -1 }]) {
      const state = roomReducer(add(), { type: 'setSeats', id: 'obj-1', ...bad })
      expect(state.error).toMatch(/Seat rows/)
      expect(state.props[0].seats).toEqual(DEFAULT_SEATS)
    }
  })

  it('keeps width and depth tied to the layout', () => {
    const state = roomReducer(add(), { type: 'setPropSize', id: 'obj-1', widthM: 3, depthM: 3 })
    expect(state.props[0].widthM).toBe(seatBlockSize(DEFAULT_SEATS).widthM)
  })
})
