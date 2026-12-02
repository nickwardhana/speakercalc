/**
 * The acoustics maths. Every formula here is written in CLAUDE.md under
 * "The acoustics rules" and explained in docs/acoustics.md.
 *
 * These are pure functions: numbers in, numbers out. There is no rounding
 * for display here; the screen rounds when it shows a number.
 *
 * Units: metres, milliseconds, dB SPL, watts, °C, m/s.
 */

/** "Twice as loud" is taken as +10 dB (CLAUDE.md, exercise 6). */
export const TWICE_AS_LOUD_DB = 10

/** Distances below this count as this, in metres. It is the 1 m spec reference point. */
const MIN_DISTANCE_M = 1

/** Speed of sound in m/s at an air temperature in °C: c = 331.3 + 0.606 × T. */
export function speedOfSound(temperatureC: number): number {
  return 331.3 + 0.606 * temperatureC
}

/**
 * SPL in dB from one speaker at a distance, using the inverse square law:
 * SPL = sensitivity + 10·log10(P) − 20·log10(d).
 *
 * @param sensitivityDb level at 1 W / 1 m, in dB
 * @param powerW amplifier power in watts; must be above 0
 * @param distanceM distance in metres; anything under 1 m counts as 1 m
 * @throws RangeError if the power is 0 W or less
 */
export function splAtDistance(sensitivityDb: number, powerW: number, distanceM: number): number {
  if (!(powerW > 0)) {
    throw new RangeError(`Power must be above 0 W (got ${powerW} W)`)
  }
  const d = Math.max(distanceM, MIN_DISTANCE_M)
  return sensitivityDb + 10 * Math.log10(powerW) - 20 * Math.log10(d)
}

/**
 * Combined level in dB of several sources arriving at one point:
 * total = 10·log10(Σ 10^(L/10)). Never add dB directly.
 */
export function combineLevels(levelsDb: number[]): number {
  const sum = levelsDb.reduce((acc, level) => acc + 10 ** (level / 10), 0)
  return 10 * Math.log10(sum)
}

/**
 * Delay in ms for a delay speaker, measured to one listener position:
 * delay = (d_main − d_delay) / c × 1000 + offset.
 * The result is never negative: anything below 0 ms becomes 0 ms.
 *
 * @param mainDistanceM distance from the main speakers to the listener, in metres
 * @param delayDistanceM distance from the delay speaker to the same listener, in metres
 * @param temperatureC air temperature in °C
 * @param offsetMs precedence (Haas) offset in ms
 */
export function delayTime(
  mainDistanceM: number,
  delayDistanceM: number,
  temperatureC: number,
  offsetMs: number,
): number {
  const c = speedOfSound(temperatureC)
  const delayMs = ((mainDistanceM - delayDistanceM) / c) * 1000 + offsetMs
  return Math.max(delayMs, 0)
}

/** Power in watts needed to raise a level by increaseDb, starting from startPowerW: P × 10^(dB/10). */
export function powerForIncrease(startPowerW: number, increaseDb: number): number {
  return startPowerW * 10 ** (increaseDb / 10)
}

/**
 * Amplifier power in watts for a target SPL at a distance, with no headroom:
 * P = 10^((target − sensitivity + 20·log10(d)) / 10).
 *
 * @param targetSplDb level wanted at the listener, in dB
 * @param sensitivityDb level at 1 W / 1 m, in dB
 * @param distanceM distance in metres; anything under 1 m counts as 1 m
 */
export function powerForTargetSpl(targetSplDb: number, sensitivityDb: number, distanceM: number): number {
  const d = Math.max(distanceM, MIN_DISTANCE_M)
  return 10 ** ((targetSplDb - sensitivityDb + 20 * Math.log10(d)) / 10)
}
