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
import { defaultPowerW, type SpeakerModel } from '../speakers/library'
import { getVenue, stageInsetM, type VenueId } from './venues'
import {
  DEFAULT_SEATS,
  PROP_INFO,
  PROP_SIZE_LIMITS,
  SEAT_LIMITS,
  seatBlockSize,
  type Prop,
  type PropKind,
  type SeatLayout,
} from './props'

/** A foldback is a stage monitor: it points back at the performers and is left out of audience levels. */
export type Role = 'main' | 'delay' | 'foldback'

/** How a speaker is drawn: with its sound path (coverage beam) or plain. */
export type SpeakerView = 'path' | 'plain'

/**
 * Beam width in degrees, used until speaker models (milestone 3) give
 * each speaker its own coverageHorizontalDeg. The beam is only drawn; it
 * never changes a level or a delay.
 */
export const DEFAULT_COVERAGE_DEG = 90

export interface PlacedSpeaker {
  id: string
  /** Metres from the left wall. */
  x: number
  /** Metres from the top (stage) wall. */
  y: number
  /** Degrees, 0 = facing down the room, clockwise positive, 0 to 360. */
  angleDeg: number
  role: Role
  /** Show the sound path beam, or draw the speaker plain. */
  view: SpeakerView
  /** The library model this speaker uses. */
  modelId: string
  /** Amplifier power for this speaker, in watts. Always above 0. */
  powerW: number
  /**
   * Height of the box's centre above the floor or stage it stands on, in
   * metres. Drawing only (the 3D view): distances stay 2D.
   */
  heightM: number
  /** On a stand, or flown from the roof. Drawing only: a flown speaker counts like any other. */
  mount: Mount
}

/** How a speaker is held up: on a stand (or the floor), or flown (hung from the roof). */
export type Mount = 'stand' | 'flown'

/** A person in the audience, where levels are read off. Drawn as a standing man. */
export interface Listener {
  id: string
  /** Metres from the left wall. */
  x: number
  /** Metres from the top (stage) wall. */
  y: number
  /** Height of the feet above the floor or stage, in metres. Drawing only. */
  heightM: number
}

export interface Room {
  /** The venue preset: it sets the seating drawn and where the stage sits. */
  venueId: VenueId
  widthM: number
  lengthM: number
  /** The stage is centred on the top wall. Its height is for the 3D view only; distances stay 2D. */
  stage: { widthM: number; depthM: number; heightM: number }
}

export interface RoomState {
  room: Room
  speakers: PlacedSpeaker[]
  listeners: Listener[]
  /** Instruments, curtains, screens and FOH gear. Drawing only, except the FOH desk's level reading. */
  props: Prop[]
  /** The selected speaker or listener. */
  selectedId: string | null
  /** Used to make the next id. It only ever goes up, so ids are never reused. */
  nextId: number
  /** A message for the user, for example about a bad room size. */
  error: string | null
}

export type Action =
  | { type: 'addSpeaker'; role: Role; model: SpeakerModel; mount?: Mount; at?: Point }
  | { type: 'setMount'; id: string; mount: Mount }
  | { type: 'addProp'; kind: PropKind; at?: Point }
  | { type: 'moveProp'; id: string; x: number; y: number }
  | { type: 'nudgeProp'; id: string; dx: number; dy: number }
  | { type: 'setPropSize'; id: string; widthM?: number; depthM?: number; tallM?: number }
  | ({ type: 'setSeats'; id: string } & Partial<SeatLayout>)
  | { type: 'moveSpeaker'; id: string; x: number; y: number }
  | { type: 'nudgeSpeaker'; id: string; dx: number; dy: number }
  | { type: 'setAngle'; id: string; angleDeg: number }
  | { type: 'setRole'; id: string; role: Role }
  | { type: 'setView'; id: string; view: SpeakerView }
  | { type: 'setModel'; id: string; modelId: string }
  | { type: 'setPower'; id: string; powerW: number }
  | { type: 'removeSpeaker'; id: string }
  | { type: 'addListener'; at?: Point }
  | { type: 'moveListener'; id: string; x: number; y: number }
  | { type: 'nudgeListener'; id: string; dx: number; dy: number }
  | { type: 'removeListener'; id: string }
  | { type: 'setHeight'; id: string; heightM: number }
  | { type: 'removeSelected' }
  | { type: 'select'; id: string | null }
  | { type: 'resizeRoom'; widthM: number; lengthM: number }
  | { type: 'setVenue'; venueId: VenueId }
  | { type: 'setStage'; widthM?: number; depthM?: number; heightM?: number }

/** Allowed stage sizes, in metres. A stage bigger than the room is drawn shrunk to fit. */
export const STAGE_LIMITS = { minM: 1, maxM: 100, maxHeightM: 3 }

/** New speakers stand on a 2 m stand; a foldback wedge sits on the stage floor. Metres to the box centre. */
export const DEFAULT_SPEAKER_HEIGHT_M = 2
export const DEFAULT_FOLDBACK_HEIGHT_M = 0.35
/** Heights stop at 30 m, high enough for a stadium delay tower. */
export const MAX_HEIGHT_M = 30
/** A flown speaker starts this high, or 1.5 m under the roof in a low room. Metres to the box centre. */
export const DEFAULT_FLOWN_HEIGHT_M = 8

export const ROOM_MIN_M = 5
export const ROOM_MAX_M = 200

export const initialState: RoomState = {
  room: { venueId: 'hall', widthM: 20, lengthM: 20, stage: { widthM: 10, depthM: 5, heightM: 1 } },
  speakers: [],
  listeners: [],
  props: [],
  selectedId: null,
  nextId: 1,
  error: null,
}

/** The stage as a rectangle in metres, centred across the room, set back from the top wall by the venue, and shrunk to fit. */
export function stageRect(room: Room): { x: number; y: number; width: number; height: number } {
  const inset = stageInsetM(room.venueId, room.widthM, room.lengthM)
  const width = Math.min(room.stage.widthM, room.widthM)
  const height = Math.min(room.stage.depthM, room.lengthM - inset)
  return { x: (room.widthM - width) / 2, y: inset, width, height }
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
  const name = { main: 'Main', delay: 'Delay', foldback: 'Foldback' }[target.role]
  return `${name} ${n}`
}

/** "Listener 1", "Listener 2" and so on, in the order they were added. */
export function listenerLabel(listeners: Listener[], id: string): string {
  const n = listeners.findIndex((l) => l.id === id)
  return n < 0 ? '' : `Listener ${n + 1}`
}

/**
 * The unit direction a speaker at this angle faces, in room coordinates.
 * 0° is straight down the room (0, 1); angles turn clockwise as seen
 * from above, so 90° faces the left wall (−1, 0).
 */
export function directionOf(angleDeg: number): Point {
  const rad = (angleDeg * Math.PI) / 180
  return { x: -Math.sin(rad), y: Math.cos(rad) }
}

/** The two edge directions of a beam coverageDeg wide, centred on angleDeg, in clockwise order. */
export function beamEdges(angleDeg: number, coverageDeg: number): [Point, Point] {
  return [directionOf(angleDeg - coverageDeg / 2), directionOf(angleDeg + coverageDeg / 2)]
}

/**
 * True when point p is inside the sound path of a speaker at `from`,
 * facing angleDeg with a beam coverageDeg wide (edges included). This is
 * for drawing only: levels never depend on it.
 */
export function inBeam(from: Point, angleDeg: number, coverageDeg: number, p: Point): boolean {
  if (coverageDeg >= 360) return true
  const dx = p.x - from.x
  const dy = p.y - from.y
  const length = Math.hypot(dx, dy)
  if (length < 1e-9) return true
  const dir = directionOf(angleDeg)
  const cos = (dx * dir.x + dy * dir.y) / length
  return cos >= Math.cos(((coverageDeg / 2) * Math.PI) / 180) - 1e-12
}

/**
 * The angle that aims a speaker at `from` towards the point `to`, using
 * the same convention as directionOf (0° down the room, clockwise, 0 to 360).
 * If the point is on the speaker itself there is no direction, so the
 * current angle is kept.
 */
export function angleTowards(from: Point, to: Point, currentDeg = 0): number {
  const dx = to.x - from.x
  const dy = to.y - from.y
  if (Math.hypot(dx, dy) < 1e-9) return currentDeg
  return normaliseAngle((Math.atan2(-dx, dy) * 180) / Math.PI)
}

function normaliseAngle(deg: number): number {
  return ((deg % 360) + 360) % 360
}

/** Where a new speaker goes: mains alternate between the stage's front corners, delays fill the room in front of the stage. */
function defaultPosition(state: RoomState, role: Role): Point {
  const { room } = state
  const stage = stageRect(room)
  const count = state.speakers.filter((s) => s.role === role).length
  if (role === 'foldback') {
    // Across the front of the stage, centre first, then left and right.
    const across = [0.5, 0.25, 0.75, 0.375, 0.625][count % 5]
    return clampToRoom(
      { x: stage.x + stage.width * across, y: stage.y + Math.max(stage.height - 1, stage.height / 2) },
      room,
    )
  }
  if (role === 'main') {
    const x = count % 2 === 0 ? stage.x : stage.x + stage.width
    return clampToRoom({ x, y: stage.y + stage.height }, room)
  }
  const x = count % 2 === 0 ? room.widthM / 4 : (room.widthM * 3) / 4
  const front = stage.y + stage.height
  const midway = front + (room.lengthM - front) / 2
  return clampToRoom({ x, y: midway + 2 * Math.floor(count / 2) }, room)
}

/** New listeners go down the middle of the audience area, then fill in to the left and right. */
function defaultListenerPosition(state: RoomState): Point {
  const { room } = state
  const stage = stageRect(room)
  const n = state.listeners.length
  const across = [0.5, 0.25, 0.75][n % 3]
  const front = stage.y + stage.height
  const midway = front + (room.lengthM - front) / 2
  return clampToRoom({ x: room.widthM * across, y: midway + 2 * Math.floor(n / 3) }, room)
}

/** Where a new object goes: instruments on the stage, the FOH gear two thirds of the way back. */
function defaultPropPosition(state: RoomState, kind: PropKind): Point {
  const { room } = state
  const stage = stageRect(room)
  const front = stage.y + stage.height
  const cx = stage.x + stage.width / 2
  const spot: Record<string, Point> = {
    'stage-back': { x: cx, y: stage.y + stage.height * 0.35 },
    'stage-left': { x: stage.x + stage.width * 0.25, y: stage.y + stage.height * 0.5 },
    'stage-right': { x: stage.x + stage.width * 0.75, y: stage.y + stage.height * 0.4 },
    'stage-front': { x: cx, y: stage.y + stage.height * 0.8 },
    'stage-rear-edge': { x: cx, y: stage.y + 0.3 },
    foh: { x: room.widthM / 2, y: front + ((room.lengthM - front) * 2) / 3 },
    // Seats start 2 m in front of the stage.
    audience: { x: cx, y: front + 2 + PROP_INFO[kind].depthM / 2 },
  }
  return clampToRoom(spot[PROP_INFO[kind].place], room)
}

const SEAT_NAMES: Record<keyof SeatLayout, string> = {
  rows: 'rows',
  perRow: 'seats per row',
  rowSpacingM: 'row spacing',
  seatWidthM: 'seat width',
  riseM: 'rise per row',
}

function updateProp(state: RoomState, id: string, change: (p: Prop) => Prop): RoomState {
  return { ...state, props: state.props.map((p) => (p.id === id ? change(p) : p)) }
}

function updateListener(state: RoomState, id: string, change: (l: Listener) => Listener): RoomState {
  return { ...state, listeners: state.listeners.map((l) => (l.id === id ? change(l) : l)) }
}

function updateSpeaker(state: RoomState, id: string, change: (s: PlacedSpeaker) => PlacedSpeaker): RoomState {
  return { ...state, speakers: state.speakers.map((s) => (s.id === id ? change(s) : s)) }
}

function stageProblem(label: string, value: number | undefined, min: number, max: number): string | null {
  if (value === undefined) return null
  if (!Number.isFinite(value)) return `Stage ${label} must be a number.`
  if (value < min || value > max) return `Stage ${label} must be between ${min} and ${max} m (got ${value} m).`
  return null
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
      const speaker: PlacedSpeaker = {
        id,
        ...(action.at ? clampToRoom(action.at, state.room) : defaultPosition(state, action.role)),
        // Foldback faces back at the performers; everything else faces the audience.
        angleDeg: action.role === 'foldback' ? 180 : 0,
        role: action.role,
        view: 'path',
        modelId: action.model.id,
        powerW: defaultPowerW(action.model),
        heightM:
          action.mount === 'flown'
            ? Math.min(DEFAULT_FLOWN_HEIGHT_M, (getVenue(state.room.venueId).wallHeightM ?? Infinity) - 1.5)
            : action.role === 'foldback'
              ? DEFAULT_FOLDBACK_HEIGHT_M
              : DEFAULT_SPEAKER_HEIGHT_M,
        mount: action.mount ?? 'stand',
      }
      return { ...state, speakers: [...state.speakers, speaker], selectedId: id, nextId: state.nextId + 1 }
    }
    case 'moveSpeaker':
      return updateSpeaker(state, action.id, (s) => ({ ...s, ...clampToRoom(action, state.room) }))
    case 'nudgeSpeaker':
      return updateSpeaker(state, action.id, (s) => ({
        ...s,
        ...clampToRoom({ x: s.x + action.dx, y: s.y + action.dy }, state.room),
      }))
    case 'setAngle': {
      const angleDeg = normaliseAngle(action.angleDeg)
      return updateProp(
        updateSpeaker(state, action.id, (s) => ({ ...s, angleDeg })),
        action.id,
        (p) => ({ ...p, angleDeg }),
      )
    }
    case 'setMount':
      return updateSpeaker(state, action.id, (s) => ({ ...s, mount: action.mount }))
    case 'addProp': {
      const id = `obj-${state.nextId}`
      const info = PROP_INFO[action.kind]
      const at = action.at ? clampToRoom(action.at, state.room) : null
      let spot = at ?? defaultPropPosition(state, action.kind)
      let heightM = info.heightM
      // A new FOH desk goes on top of the FOH box: the first one when no spot is given,
      // or the one under the chosen spot.
      const box =
        action.kind === 'foh-desk'
          ? state.props.find(
              (p) =>
                p.kind === 'foh-box' && (!at || Math.hypot(at.x - p.x, at.y - p.y) <= Math.max(p.widthM, p.depthM) / 2),
            )
          : undefined
      if (box) {
        if (!at) spot = { x: box.x, y: box.y }
        heightM = box.heightM + box.tallM
      }
      const prop: Prop = {
        id,
        kind: action.kind,
        ...spot,
        // Seats face the stage; everything else faces the audience.
        angleDeg: action.kind === 'seat-rows' ? 180 : 0,
        ...(action.kind === 'seat-rows' ? { seats: { ...DEFAULT_SEATS } } : {}),
        widthM: action.kind === 'curtain' ? stageRect(state.room).width : info.widthM,
        depthM: info.depthM,
        tallM: info.tallM,
        heightM,
      }
      return { ...state, props: [...state.props, prop], selectedId: id, nextId: state.nextId + 1 }
    }
    case 'moveProp':
      return updateProp(state, action.id, (p) => ({ ...p, ...clampToRoom(action, state.room) }))
    case 'nudgeProp':
      return updateProp(state, action.id, (p) => ({
        ...p,
        ...clampToRoom({ x: p.x + action.dx, y: p.y + action.dy }, state.room),
      }))
    case 'setSeats': {
      const { type: _type, id, ...change } = action
      for (const key of Object.keys(change) as (keyof SeatLayout)[]) {
        const v = change[key]
        const limit = SEAT_LIMITS[key]
        if (v === undefined) continue
        if (!(Number.isFinite(v) && v >= limit.min && v <= limit.max) || (limit.whole && !Number.isInteger(v))) {
          const kind = limit.whole ? 'a whole number' : 'a number'
          return {
            ...state,
            error: `Seat rows: ${SEAT_NAMES[key]} must be ${kind} from ${limit.min} to ${limit.max}${limit.unit} (got ${v}).`,
          }
        }
      }
      const next = updateProp(state, id, (p) => {
        if (p.kind !== 'seat-rows') return p
        const seats = { ...(p.seats ?? DEFAULT_SEATS), ...change }
        return { ...p, seats, ...seatBlockSize(seats) }
      })
      return { ...next, error: null }
    }
    case 'setPropSize': {
      const { minM, maxM } = PROP_SIZE_LIMITS
      for (const [label, v] of [
        ['width', action.widthM],
        ['depth', action.depthM],
        ['height', action.tallM],
      ] as const) {
        if (v !== undefined && !(Number.isFinite(v) && v >= minM && v <= maxM)) {
          return { ...state, error: `Object size: ${label} must be between ${minM} and ${maxM} m (got ${v} m).` }
        }
      }
      const next = updateProp(state, action.id, (p) => ({
        ...p,
        // A seat block's footprint follows its rows and seats, so only its height can be set here.
        widthM: p.seats ? p.widthM : (action.widthM ?? p.widthM),
        depthM: p.seats ? p.depthM : (action.depthM ?? p.depthM),
        tallM: action.tallM ?? p.tallM,
      }))
      return { ...next, error: null }
    }
    case 'setRole':
      return updateSpeaker(state, action.id, (s) => ({ ...s, role: action.role }))
    case 'setView':
      return updateSpeaker(state, action.id, (s) => ({ ...s, view: action.view }))
    case 'setModel':
      return updateSpeaker(state, action.id, (s) => ({ ...s, modelId: action.modelId }))
    case 'setPower': {
      // 0 W or less is an input error (CLAUDE.md): keep the old power and say why.
      if (!(action.powerW > 0) || !Number.isFinite(action.powerW)) {
        return { ...state, error: `Power must be above 0 W (got ${action.powerW} W). The old power was kept.` }
      }
      const next = updateSpeaker(state, action.id, (s) => ({ ...s, powerW: action.powerW }))
      return { ...next, error: null }
    }
    case 'removeSpeaker':
      return {
        ...state,
        speakers: state.speakers.filter((s) => s.id !== action.id),
        selectedId: state.selectedId === action.id ? null : state.selectedId,
      }
    case 'addListener': {
      const id = `lst-${state.nextId}`
      const listener: Listener = {
        id,
        ...(action.at ? clampToRoom(action.at, state.room) : defaultListenerPosition(state)),
        heightM: 0,
      }
      return { ...state, listeners: [...state.listeners, listener], selectedId: id, nextId: state.nextId + 1 }
    }
    case 'moveListener':
      return updateListener(state, action.id, (l) => ({ ...l, ...clampToRoom(action, state.room) }))
    case 'nudgeListener':
      return updateListener(state, action.id, (l) => ({
        ...l,
        ...clampToRoom({ x: l.x + action.dx, y: l.y + action.dy }, state.room),
      }))
    case 'removeListener':
      return {
        ...state,
        listeners: state.listeners.filter((l) => l.id !== action.id),
        selectedId: state.selectedId === action.id ? null : state.selectedId,
      }
    case 'setHeight': {
      if (!Number.isFinite(action.heightM)) {
        return { ...state, error: `Height must be a number (got ${action.heightM}). The old height was kept.` }
      }
      const heightM = Math.min(Math.max(action.heightM, 0), MAX_HEIGHT_M)
      return {
        ...updateProp(
          updateListener(
            updateSpeaker(state, action.id, (s) => ({ ...s, heightM })),
            action.id,
            (l) => ({ ...l, heightM }),
          ),
          action.id,
          (p) => ({ ...p, heightM }),
        ),
        error: null,
      }
    }
    case 'removeSelected': {
      const id = state.selectedId
      if (id === null) return state
      return {
        ...state,
        speakers: state.speakers.filter((s) => s.id !== id),
        listeners: state.listeners.filter((l) => l.id !== id),
        props: state.props.filter((p) => p.id !== id),
        selectedId: null,
      }
    }
    case 'select':
      return { ...state, selectedId: action.id }
    case 'setStage': {
      const { minM, maxM, maxHeightM } = STAGE_LIMITS
      const problem =
        stageProblem('width', action.widthM, minM, maxM) ??
        stageProblem('depth', action.depthM, minM, maxM) ??
        stageProblem('height', action.heightM, 0, maxHeightM)
      if (problem) return { ...state, error: problem }
      const old = state.room.stage
      const stage = {
        widthM: action.widthM ?? old.widthM,
        depthM: action.depthM ?? old.depthM,
        heightM: action.heightM ?? old.heightM,
      }
      return { ...state, room: { ...state.room, stage }, error: null }
    }
    case 'setVenue': {
      const venue = getVenue(action.venueId)
      const oldStage = stageRect(state.room)
      const room: Room = { ...state.room, venueId: venue.id, widthM: venue.widthM, lengthM: venue.lengthM }
      const newStage = stageRect(room)
      // Keep everything in the same place relative to the middle of the stage front, then pull it inside the walls.
      const dx = newStage.x + newStage.width / 2 - (oldStage.x + oldStage.width / 2)
      const dy = newStage.y + newStage.height - (oldStage.y + oldStage.height)
      const shift = (p: Point) => clampToRoom({ x: p.x + dx, y: p.y + dy }, room)
      return {
        ...state,
        room,
        speakers: state.speakers.map((s) => ({ ...s, ...shift(s) })),
        listeners: state.listeners.map((l) => ({ ...l, ...shift(l) })),
        props: state.props.map((p) => ({ ...p, ...shift(p) })),
        error: null,
      }
    }
    case 'resizeRoom': {
      const problem = sizeProblem('Width', action.widthM) ?? sizeProblem('Length', action.lengthM)
      if (problem) return { ...state, error: problem }
      const room: Room = { ...state.room, widthM: action.widthM, lengthM: action.lengthM }
      return {
        ...state,
        room,
        speakers: state.speakers.map((s) => ({ ...s, ...clampToRoom(s, room) })),
        listeners: state.listeners.map((l) => ({ ...l, ...clampToRoom(l, room) })),
        props: state.props.map((p) => ({ ...p, ...clampToRoom(p, room) })),
        error: null,
      }
    }
  }
}
