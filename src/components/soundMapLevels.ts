/**
 * Levels used by the sound map's dB lines and the listener bar. Display
 * only: these never change a calculated level.
 */

/** Target and limit from CLAUDE.md. Fixed until the warnings work adds controls for them. */
export const TARGET_DB = 95
export const LIMIT_DB = 100

/** The levels marked on the map: every 6 dB, from 120 dB down to 78 dB. */
export const KEY_LEVELS_DB = [120, 114, 108, 102, 96, 90, 84, 78]
