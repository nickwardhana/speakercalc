import type { Source } from '../acoustics/soundMap'
import type { SpeakerModel } from '../speakers/library'
import type { PlacedSpeaker } from './room'

/**
 * The placed speakers the audience hears, as sources: each needs a known
 * model and a power above 0. A speaker whose model is missing is left out,
 * and so is foldback, which is for the stage only.
 */
export function speakerSources(
  speakers: PlacedSpeaker[],
  models: SpeakerModel[],
): { speakerId: string; source: Source }[] {
  const byId = new Map(models.map((m) => [m.id, m]))
  return speakers.flatMap((s) => {
    const model = byId.get(s.modelId)
    return model && s.powerW > 0 && s.role !== 'foldback'
      ? [{ speakerId: s.id, source: { x: s.x, y: s.y, sensitivityDb: model.sensitivityDb, powerW: s.powerW } }]
      : []
  })
}
