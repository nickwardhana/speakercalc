import { describe, expect, it } from 'vitest'
import { speakerSources } from './sources'
import type { PlacedSpeaker, Role } from './room'
import type { SpeakerModel } from '../speakers/library'

const model = { id: 'm', sensitivityDb: 97 } as SpeakerModel
const placed = (id: string, modelId: string, role: Role = 'main'): PlacedSpeaker => ({
  id,
  x: 1,
  y: 2,
  angleDeg: 0,
  role,
  view: 'path',
  modelId,
  powerW: 100,
  heightM: 2,
  mount: 'stand',
})

describe('speaker sources for the audience', () => {
  it('takes sensitivity from the model and position and power from the placed speaker', () => {
    expect(speakerSources([placed('a', 'm')], [model])).toEqual([
      { speakerId: 'a', source: { x: 1, y: 2, sensitivityDb: 97, powerW: 100 } },
    ])
  })

  it('leaves out a speaker whose model is unknown', () => {
    expect(speakerSources([placed('a', 'gone'), placed('b', 'm')], [model]).map((s) => s.speakerId)).toEqual(['b'])
  })

  it('counts mains and delays but leaves out foldback, which is for the stage only', () => {
    const speakers = [placed('a', 'm', 'main'), placed('b', 'm', 'foldback'), placed('c', 'm', 'delay')]
    expect(speakerSources(speakers, [model]).map((s) => s.speakerId)).toEqual(['a', 'c'])
  })
})

describe('flown speakers', () => {
  it('count towards audience levels like any main or delay', () => {
    const flown = { ...placed('f', 'm', 'main'), mount: 'flown' as const, heightM: 8 }
    expect(speakerSources([flown], [model]).map((s) => s.speakerId)).toEqual(['f'])
  })
})
