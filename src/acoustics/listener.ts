/**
 * What a listener (a person placed in the room) hears: the level from
 * each speaker and the combined total. Uses only the milestone 1 formulas.
 */

import { combineLevels, splAtDistance } from './acoustics'
import { distance, type Point } from './geometry'
import type { Source } from './soundMap'

export interface ListenerLevels {
  /** Level from each source, in the same order as the sources, in dB. */
  perSpeakerDb: number[]
  /** All sources combined, in dB, or null when there are none. */
  combinedDb: number | null
}

export function levelsAtListener(listener: Point, sources: Source[]): ListenerLevels {
  const perSpeakerDb = sources.map((s) => splAtDistance(s.sensitivityDb, s.powerW, distance(listener, s)))
  return { perSpeakerDb, combinedDb: perSpeakerDb.length ? combineLevels(perSpeakerDb) : null }
}

export type ComfortBand = 'comfortable' | 'loud' | 'too-loud'

/**
 * How much a listener can handle, using the target and limit in CLAUDE.md:
 * comfortable at or below the target, loud up to the limit, and too loud
 * above the limit.
 */
export function comfortBand(levelDb: number, targetDb: number, limitDb: number): ComfortBand {
  if (levelDb <= targetDb) return 'comfortable'
  if (levelDb <= limitDb) return 'loud'
  return 'too-loud'
}
