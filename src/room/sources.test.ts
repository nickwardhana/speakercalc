import { describe, expect, it } from 'vitest'
import { speakerSources } from './sources'
import type { PlacedSpeaker } from './room'
import type { SpeakerModel } from '../speakers/library'

const model = { id: 'm', sensitivityDb: 97 } as SpeakerModel
const placed = (id: string, modelId: string): PlacedSpeaker => ({
  id,
  x: 1,
  y: 2,
  angleDeg: 0,
  role: 'main',
  view: 'path',
  modelId,
  powerW: 100,
})

describe('speaker sources', () => {
  it('takes sensitivity from the model and position and power from the placed speaker', () => {
    expect(speakerSources([placed('a', 'm')], [model])).toEqual([
      { speakerId: 'a', source: { x: 1, y: 2, sensitivityDb: 97, powerW: 100 } },
    ])
  })

  it('leaves out a speaker whose model is unknown', () => {
    expect(speakerSources([placed('a', 'gone'), placed('b', 'm')], [model]).map((s) => s.speakerId)).toEqual(['b'])
  })
})
