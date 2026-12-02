/**
 * Room state for the plan view: the room, its stage and the placed
 * speakers. This is pure logic with no React; components dispatch actions
 * to roomReducer.
 *
 * Positions are in metres from the room's top-left corner, with x running
 * right and y running down, away from the stage. Angles are in degrees:
 * 0° faces straight down the room (away from the stage) and positive
 * angles turn clockwise as seen from above.
 */

import type { Point } from '../acoustics/geometry'

export type Role = 'main' | 'delay'

export interface PlacedSpeaker {
  id: string
  /** Metres from the left wall. */
  x: number
  /** Metres from the top (stage) wall. */
  y: number
  /** Degrees, 0 = facing down the room, clockwise positive, 0 to 360. */
  angleDeg: number
  role: Role
}

export interface Room {
  widthM: number
  lengthM: number
  /** The stage is centred on the top wall. */
  stage: { widthM: number; depthM: number }
}

export interface RoomState {
  room: Room
  speakers: PlacedSpeaker[]
  selectedId: string | null
  /** Used to make the next id. It only ever goes up, so ids are never reused. */
  nextId: number
  /** A message for the user, for example about a bad room size. */
  error: string | null
}

export type Action =
  | { type: 'addSpeaker'; role: Role }
  | { type: 'moveSpeaker'; id: string; x: number; y: number }
  | { type: 'nudgeSpeaker'; id: string; dx: number; dy: number }
  | { type: 'setAngle'; id: string; angleDeg: number }
  | { type: 'setRole'; id: string; role: Role }
  | { type: 'removeSpeaker'; id: string }
  | { type: 'select'; id: string | null }
  | { type: 'resizeRoom'; widthM: number; lengthM: number }

export const ROOM_MIN_M = 5
export const ROOM_MAX_M = 100

export const initialState: RoomState = {
  room: { widthM: 20, lengthM: 20, stage: { widthM: 10, depthM: 5 } },
  speakers: [],
  selectedId: null,
  nextId: 1,
  error: null,
}

/** The stage as a rectangle in metres, centred on the top wall and shrunk to fit the room. */
export function stageRect(room: Room): { x: number; y: number; width: number; height: number } {
  const width = Math.min(room.stage.widthM, room.widthM)
  const height = Math.min(room.stage.depthM, room.lengthM)
  return { x: (room.widthM - width) / 2, y: 0, width, height }
}

/** The nearest point inside the room, walls included. */
export function clampToRoom(p: Point, room: Room): Point {
  return {
    x: Math.min(Math.max(p.x, 0), room.widthM),
    y: Math.min(Math.max(p.y, 0), room.lengthM),
  }
}

/** A short label such as "Main 2" or "Delay 1", numbered by role in the order speakers were added. */
export function speakerLabel(speakers: PlacedSpeaker[], id: string): string {
  const target = speakers.find((s) => s.id === id)
  if (!target) return ''
  const sameRole = speakers.filter((s) => s.role === target.role)
  const n = sameRole.findIndex((s) => s.id === id) + 1
  return `${target.role === 'main' ? 'Main' : 'Delay'} ${n}`
}

function normaliseAngle(deg: number): number {
  return ((deg % 360) + 360) % 360
}

/** Where a new speaker goes: mains alternate between the stage's front corners, delays fill the room in front of the stage. */
function defaultPosition(state: RoomState, role: Role): Point {
  const { room } = state
  const stage = stageRect(room)
  const count = state.speakers.filter((s) => s.role === role).length
  if (role === 'main') {
    const x = count % 2 === 0 ? stage.x : stage.x + stage.width
    return clampToRoom({ x, y: stage.height }, room)
  }
  const x = count % 2 === 0 ? room.widthM / 4 : (room.widthM * 3) / 4
  const midway = stage.height + (room.lengthM - stage.height) / 2
  return clampToRoom({ x, y: midway + 2 * Math.floor(count / 2) }, room)
}

function updateSpeaker(
  state: RoomState,
  id: string,
  change: (s: PlacedSpeaker) => PlacedSpeaker,
): RoomState {
  return { ...state, speakers: state.speakers.map((s) => (s.id === id ? change(s) : s)) }
}

function sizeProblem(label: string, value: number): string | null {
  if (!Number.isFinite(value)) return `${label} must be a number.`
  if (value < ROOM_MIN_M || value > ROOM_MAX_M) {
    return `${label} must be between ${ROOM_MIN_M} and ${ROOM_MAX_M} m (got ${value} m).`
  }
  return null
}

export function roomReducer(state: RoomState, action: Action): RoomState {
  switch (action.type) {
    case 'addSpeaker': {
      const id = `spk-${state.nextId}`
      const speaker: PlacedSpeaker = { id, ...defaultPosition(state, action.role), angleDeg: 0, role: action.role }
      return { ...state, speakers: [...state.speakers, speaker], selectedId: id, nextId: state.nextId + 1 }
    }
    case 'moveSpeaker':
      return updateSpeaker(state, action.id, (s) => ({ ...s, ...clampToRoom(action, state.room) }))
    case 'nudgeSpeaker':
      return updateSpeaker(state, action.id, (s) => ({
        ...s,
        ...clampToRoom({ x: s.x + action.dx, y: s.y + action.dy }, state.room),
      }))
    case 'setAngle':
      return updateSpeaker(state, action.id, (s) => ({ ...s, angleDeg: normaliseAngle(action.angleDeg) }))
    case 'setRole':
      return updateSpeaker(state, action.id, (s) => ({ ...s, role: action.role }))
    case 'removeSpeaker':
      return {
        ...state,
        speakers: state.speakers.filter((s) => s.id !== action.id),
        selectedId: state.selectedId === action.id ? null : state.selectedId,
      }
    case 'select':
      return { ...state, selectedId: action.id }
    case 'resizeRoom': {
      const problem = sizeProblem('Width', action.widthM) ?? sizeProblem('Length', action.lengthM)
      if (problem) return { ...state, error: problem }
      const room: Room = { ...state.room, widthM: action.widthM, lengthM: action.lengthM }
      return {
        ...state,
        room,
        speakers: state.speakers.map((s) => ({ ...s, ...clampToRoom(s, room) })),
        error: null,
      }
    }
  }
}
