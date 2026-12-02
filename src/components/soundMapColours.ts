/**
 * Colours for the shaded sound map. This is display only: it turns a level
 * in dB into a colour and never changes a level.
 */

/** Target and limit from CLAUDE.md. Fixed until the warnings work adds controls for them. */
export const TARGET_DB = 95
export const LIMIT_DB = 100

/** The levels marked on the map and its key: every 6 dB, from 120 dB down to 78 dB. */
export const KEY_LEVELS_DB = [120, 114, 108, 102, 96, 90, 84, 78]

/** The colour scale covers the marked levels. */
export const MAP_MIN_DB = 78
export const MAP_MAX_DB = 120

type Rgb = [number, number, number]

/** Blue (quiet) through green to yellow at the target, orange at the limit, red above and dark red at the top. */
export const COLOUR_STOPS: { db: number; rgb: Rgb }[] = [
  { db: MAP_MIN_DB, rgb: [44, 123, 182] },
  { db: 87, rgb: [26, 168, 132] },
  { db: TARGET_DB, rgb: [250, 212, 40] },
  { db: LIMIT_DB, rgb: [244, 109, 67] },
  { db: 110, rgb: [215, 25, 28] },
  { db: MAP_MAX_DB, rgb: [120, 0, 40] },
]

/** The colour for a level. Levels outside the scale get the end colour. */
export function levelColour(db: number): Rgb {
  const stops = COLOUR_STOPS
  if (!(db > stops[0].db)) return stops[0].rgb
  for (let i = 1; i < stops.length; i++) {
    const hi = stops[i]
    if (db <= hi.db) {
      const lo = stops[i - 1]
      const t = (db - lo.db) / (hi.db - lo.db)
      return lo.rgb.map((v, k) => Math.round(v + (hi.rgb[k] - v) * t)) as Rgb
    }
  }
  return stops[stops.length - 1].rgb
}

/** A CSS linear-gradient running along the scale, for the colour key. */
export function keyGradient(): string {
  const span = MAP_MAX_DB - MAP_MIN_DB
  const parts = COLOUR_STOPS.map(
    (s) => `rgb(${s.rgb.join(' ')}) ${(((s.db - MAP_MIN_DB) / span) * 100).toFixed(1)}%`,
  )
  return `linear-gradient(to right, ${parts.join(', ')})`
}
