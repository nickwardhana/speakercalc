/**
 * The speaker library: loading and checking speaker model files.
 * This is pure logic with no React. A bad entry is skipped with a clear
 * message, and a bad file never throws. The rules are in CLAUDE.md under
 * "Speaker data".
 */

export interface SpeakerModel {
  id: string
  manufacturer: string
  model: string
  description: string
  /** dB SPL at 1 W / 1 m. */
  sensitivityDb: number
  /** Rated continuous power, in watts. */
  powerContinuousW: number
  /** Continuous maximum SPL at 1 m, in dB; null when only a peak figure is published. */
  maxSplDb: number | null
  impedanceOhms: number
  coverageHorizontalDeg: number
  coverageVerticalDeg: number
  sources?: string[]
  notes?: string
  checkedBy?: string | null
}

export interface LibraryResult {
  models: SpeakerModel[]
  /** One plain-English line per problem, for the user to read. */
  problems: string[]
}

interface Range {
  field: keyof SpeakerModel
  min: number
  max: number
  unit: string
  /** Strictly above min, rather than at or above it. */
  aboveMin?: boolean
  nullable?: boolean
}

const RANGES: Range[] = [
  { field: 'sensitivityDb', min: 70, max: 115, unit: 'dB' },
  { field: 'powerContinuousW', min: 0, max: 20000, unit: 'W', aboveMin: true },
  { field: 'maxSplDb', min: 80, max: 150, unit: 'dB', nullable: true },
  { field: 'impedanceOhms', min: 2, max: 32, unit: 'ohms' },
  { field: 'coverageHorizontalDeg', min: 1, max: 360, unit: '°' },
  { field: 'coverageVerticalDeg', min: 1, max: 360, unit: '°' },
]

const TEXT_FIELDS = ['id', 'manufacturer', 'model'] as const

/** Default power for a newly placed speaker: 100 W, or the model's rating if lower. */
export function defaultPowerW(model: SpeakerModel): number {
  return Math.min(100, model.powerContinuousW)
}

/** "Martin Audio CDD12" */
export function modelLabel(model: SpeakerModel): string {
  return `${model.manufacturer} ${model.model}`
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function nameOf(entry: unknown, index: number): string {
  if (isRecord(entry)) {
    if (typeof entry.model === 'string' && entry.model.trim()) return entry.model.trim()
    if (typeof entry.id === 'string' && entry.id.trim()) return entry.id.trim()
  }
  return `Entry ${index + 1}`
}

/** The first problem with one entry, or null if it is fine. */
function entryProblem(entry: unknown, name: string): string | null {
  if (!isRecord(entry)) return `${name}: is not a speaker entry (expected an object with fields).`

  for (const field of TEXT_FIELDS) {
    const v = entry[field]
    if (v === undefined) return `${name}: ${field} is missing.`
    if (typeof v !== 'string' || !v.trim()) return `${name}: ${field} must be some text.`
  }
  if (entry.description !== undefined && typeof entry.description !== 'string') {
    return `${name}: description must be text.`
  }

  for (const r of RANGES) {
    const v = entry[r.field]
    if (v === undefined) return `${name}: ${r.field} is missing.`
    if (v === null && r.nullable) continue
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      return `${name}: ${r.field} must be a number (got ${JSON.stringify(v)}).`
    }
    const tooLow = r.aboveMin ? v <= r.min : v < r.min
    if (tooLow || v > r.max) {
      const lower = r.aboveMin ? `above ${r.min}` : `${r.min}`
      return `${name}: ${r.field} ${v} ${r.unit} is outside ${lower}–${r.max} ${r.unit}.`
    }
  }
  return null
}

function toModel(entry: Record<string, unknown>): SpeakerModel {
  const model: SpeakerModel = {
    id: (entry.id as string).trim(),
    manufacturer: (entry.manufacturer as string).trim(),
    model: (entry.model as string).trim(),
    description: typeof entry.description === 'string' ? entry.description : '',
    sensitivityDb: entry.sensitivityDb as number,
    powerContinuousW: entry.powerContinuousW as number,
    maxSplDb: entry.maxSplDb as number | null,
    impedanceOhms: entry.impedanceOhms as number,
    coverageHorizontalDeg: entry.coverageHorizontalDeg as number,
    coverageVerticalDeg: entry.coverageVerticalDeg as number,
  }
  if (Array.isArray(entry.sources)) model.sources = entry.sources.filter((s) => typeof s === 'string')
  if (typeof entry.notes === 'string') model.notes = entry.notes
  if (typeof entry.checkedBy === 'string' || entry.checkedBy === null) model.checkedBy = entry.checkedBy
  return model
}

/** Check a parsed library file. Good entries become models; each bad one becomes a problem line. */
export function validateLibrary(json: unknown): LibraryResult {
  if (!isRecord(json) || !Array.isArray(json.speakers)) {
    return { models: [], problems: ['This file has no "speakers" list, so no speakers were imported.'] }
  }
  const models: SpeakerModel[] = []
  const problems: string[] = []
  const seen = new Set<string>()
  json.speakers.forEach((entry: unknown, index: number) => {
    const name = nameOf(entry, index)
    const problem = entryProblem(entry, name)
    if (problem) {
      problems.push(problem)
      return
    }
    const model = toModel(entry as Record<string, unknown>)
    if (seen.has(model.id)) {
      problems.push(`${name}: the id "${model.id}" is already used earlier in this file, so this entry was skipped.`)
      return
    }
    seen.add(model.id)
    models.push(model)
  })
  return { models, problems }
}

/** Read the text of a library file. Never throws. */
export function parseLibraryText(text: string): LibraryResult {
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    return { models: [], problems: ['This file is not valid JSON, so no speakers were imported.'] }
  }
  return validateLibrary(json)
}

/** Add imported models to the library. A model with the same id replaces the old one in place. */
export function mergeLibrary(existing: SpeakerModel[], incoming: SpeakerModel[]): SpeakerModel[] {
  const byId = new Map(incoming.map((m) => [m.id, m]))
  const merged = existing.map((m) => byId.get(m.id) ?? m)
  const existingIds = new Set(existing.map((m) => m.id))
  return [...merged, ...incoming.filter((m) => !existingIds.has(m.id))]
}
