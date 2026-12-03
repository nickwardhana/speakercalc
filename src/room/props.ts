/**
 * Objects placed in the room: instruments, curtains, screens and the
 * front-of-house (FOH) box and desk. They are drawings only: they never
 * block, absorb or reflect sound (reflections are out of scope until after
 * milestone 6). The FOH desk also shows the level at the mix position.
 */

export type PropKind =
  | 'drums'
  | 'keyboard'
  | 'guitar-amp'
  | 'bass-amp'
  | 'mic-stand'
  | 'curtain'
  | 'screen'
  | 'foh-box'
  | 'foh-desk'
  | 'riser'
  | 'seat-rows'

export interface Prop {
  id: string
  kind: PropKind
  /** Centre of the object, metres from the left wall and from the top wall. */
  x: number
  y: number
  /** Which way its front faces, the same convention as speakers. Instruments face the audience (0°). */
  angleDeg: number
  /** Size: across, front to back, and how tall, in metres. */
  widthM: number
  depthM: number
  tallM: number
  /** How far its base is lifted above the floor or stage under it, in metres (a screen on a stand, say). */
  heightM: number
  /** Only for seat rows: how the block is laid out. Its width and depth follow from this. */
  seats?: SeatLayout
}

/** A block of straight seat rows facing the way the block faces (the stage, at 180°). */
export interface SeatLayout {
  rows: number
  perRow: number
  /** Front of one row to the front of the next, in metres. */
  rowSpacingM: number
  /** Width of one seat, in metres. */
  seatWidthM: number
  /** How much each row is higher than the one in front, in metres (0 for a flat floor). */
  riseM: number
}

/** A new block: 10 rows of 20 seats, 0.9 m apart and 0.5 m wide, on a flat floor (typical round figures). */
export const DEFAULT_SEATS: SeatLayout = { rows: 10, perRow: 20, rowSpacingM: 0.9, seatWidthM: 0.5, riseM: 0 }

/** Allowed seat layout values; whole numbers for rows and seats. */
export const SEAT_LIMITS: Record<keyof SeatLayout, { min: number; max: number; unit: string; whole: boolean }> = {
  rows: { min: 1, max: 100, unit: '', whole: true },
  perRow: { min: 1, max: 200, unit: '', whole: true },
  rowSpacingM: { min: 0.6, max: 2, unit: ' m', whole: false },
  seatWidthM: { min: 0.4, max: 1, unit: ' m', whole: false },
  riseM: { min: 0, max: 1, unit: ' m', whole: false },
}

/** The footprint of a seat block, in metres. */
export function seatBlockSize(s: SeatLayout): { widthM: number; depthM: number } {
  return { widthM: s.perRow * s.seatWidthM, depthM: s.rows * s.rowSpacingM }
}

/** How many seats a block holds. */
export function seatCount(s: SeatLayout): number {
  return s.rows * s.perRow
}

/** Where a new object goes. */
export type PropPlace =
  'audience' | 'stage-back' | 'stage-left' | 'stage-right' | 'stage-front' | 'stage-rear-edge' | 'foh'

export interface PropInfo {
  name: string
  widthM: number
  depthM: number
  tallM: number
  /** Default lift above the surface under it, in metres. */
  heightM: number
  place: PropPlace
}

/** Default sizes are typical round figures, for drawing only. */
export const PROP_INFO: Record<PropKind, PropInfo> = {
  drums: { name: 'Drum kit', widthM: 2, depthM: 1.8, tallM: 1.3, heightM: 0, place: 'stage-back' },
  keyboard: { name: 'Keyboard', widthM: 1.4, depthM: 0.5, tallM: 1, heightM: 0, place: 'stage-left' },
  'guitar-amp': { name: 'Guitar amp', widthM: 0.7, depthM: 0.35, tallM: 0.6, heightM: 0, place: 'stage-right' },
  'bass-amp': { name: 'Bass amp', widthM: 0.6, depthM: 0.5, tallM: 1.2, heightM: 0, place: 'stage-right' },
  'mic-stand': { name: 'Mic stand', widthM: 0.4, depthM: 0.4, tallM: 1.6, heightM: 0, place: 'stage-front' },
  curtain: { name: 'Curtain', widthM: 10, depthM: 0.2, tallM: 6, heightM: 0, place: 'stage-rear-edge' },
  screen: { name: 'Large screen', widthM: 6, depthM: 0.3, tallM: 3.4, heightM: 2.5, place: 'stage-rear-edge' },
  'foh-box': { name: 'FOH box', widthM: 4, depthM: 3, tallM: 0.5, heightM: 0, place: 'foh' },
  'foh-desk': { name: 'FOH desk', widthM: 1.8, depthM: 0.9, tallM: 1, heightM: 0, place: 'foh' },
  'seat-rows': {
    name: 'Seat rows',
    ...seatBlockSize(DEFAULT_SEATS),
    tallM: 0.9,
    heightM: 0,
    place: 'audience',
  },
  riser: { name: 'Stage riser', widthM: 2, depthM: 2, tallM: 0.4, heightM: 0, place: 'stage-back' },
}

/** True when a floor-plan point lies on an object's footprint, allowing for which way it is turned. */
export function onProp(prop: Prop, p: { x: number; y: number }): boolean {
  const a = (prop.angleDeg * Math.PI) / 180
  const dx = p.x - prop.x
  const dy = p.y - prop.y
  const across = dx * Math.cos(a) + dy * Math.sin(a)
  const along = -dx * Math.sin(a) + dy * Math.cos(a)
  return Math.abs(across) <= prop.widthM / 2 && Math.abs(along) <= prop.depthM / 2
}

/** True for objects that people and things can stand on: risers and seat rows. */
export function canStandOn(kind: PropKind): boolean {
  return kind === 'riser' || kind === 'seat-rows'
}

/**
 * How high above the object's base a point on it stands: the deck of a riser,
 * or the row under it in a block of seats (the front row is lowest). Null when
 * the point is off the object or the object is not something to stand on.
 */
export function standingHeightOn(prop: Prop, p: { x: number; y: number }): number | null {
  if (!canStandOn(prop.kind) || !onProp(prop, p)) return null
  if (prop.kind === 'riser') return prop.heightM + prop.tallM
  const s = prop.seats ?? DEFAULT_SEATS
  const a = (prop.angleDeg * Math.PI) / 180
  // Distance back from the front edge; the front faces the way the block faces.
  const along = -(p.x - prop.x) * Math.sin(a) + (p.y - prop.y) * Math.cos(a)
  const back = prop.depthM / 2 - along
  const row = Math.min(Math.max(Math.floor(back / s.rowSpacingM), 0), s.rows - 1)
  return prop.heightM + row * s.riseM
}

/** Allowed object sizes, in metres. */
export const PROP_SIZE_LIMITS = { minM: 0.1, maxM: 100 }

/** "Drum kit 1", "Curtain 2" and so on, numbered by kind in the order they were added. */
export function propLabel(props: Prop[], id: string): string {
  const target = props.find((p) => p.id === id)
  if (!target) return ''
  const n = props.filter((p) => p.kind === target.kind).findIndex((p) => p.id === id) + 1
  return `${PROP_INFO[target.kind].name} ${n}`
}
