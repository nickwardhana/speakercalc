import type { Dispatch } from 'react'
import { AlertTriangle, Trash2 } from 'lucide-react'
import type { Action, Role, RoomState, SpeakerView } from '../room/room'
import { speakerLabel } from '../room/room'
import type { SpeakerModel } from '../speakers/library'
import { modelLabel } from '../speakers/library'
import { splAtDistance } from '../acoustics/acoustics'
import { NumberField } from './NumberField'
import { SpeakerDrawing } from './SpeakerDrawing'

interface Props {
  state: RoomState
  dispatch: Dispatch<Action>
  models: SpeakerModel[]
}

export function SpeakerPanel({ state, dispatch, models }: Props) {
  const speaker = state.speakers.find((s) => s.id === state.selectedId)

  if (!speaker) {
    return (
      <aside className="side-panel">
        <h2>Speakers</h2>
        {state.speakers.length === 0 ? (
          <p>Add a main, delay or foldback speaker from the toolbar, then drag it into place.</p>
        ) : (
          <p>Select a speaker in the room to change it.</p>
        )}
        <p className="hint">
          Tip: with a speaker selected, the arrow keys move it 0.1 m (1 m with Shift), [ and ] turn it 5°, and Delete removes it. Drag the blue dotted circle to turn it.
          Hover over a speaker to switch its sound path on or off.
        </p>
      </aside>
    )
  }

  const { id } = speaker
  const model = models.find((m) => m.id === speaker.modelId)
  const overRating = model !== undefined && speaker.powerW > model.powerContinuousW

  return (
    <aside className="side-panel">
      <h2>Selected: {speakerLabel(state.speakers, id)}</h2>
      <div className="selected-drawing">
        <SpeakerDrawing modelId={speaker.modelId} width={72} height={120} />
        <span>{model ? modelLabel(model) : `Unknown model (${speaker.modelId})`}</span>
      </div>
      <label className="field model-field">
        <span>Model</span>
        <select value={speaker.modelId} onChange={(e) => dispatch({ type: 'setModel', id, modelId: e.target.value })}>
          {!model && <option value={speaker.modelId}>Unknown model ({speaker.modelId})</option>}
          {models.map((m) => (
            <option key={m.id} value={m.id}>
              {modelLabel(m)}
            </option>
          ))}
        </select>
      </label>
      <div className="field-row">
        <NumberField
          label="Power"
          unit="W"
          value={speaker.powerW}
          decimals={0}
          step={10}
          onCommit={(powerW) => dispatch({ type: 'setPower', id, powerW })}
        />
        <div className="rating">
          {model && (
            <>
              Rated {model.powerContinuousW} W
              <br />
              {model.maxSplDb === null ? 'Max SPL: peak only published' : `Max ${model.maxSplDb} dB continuous`}
            </>
          )}
        </div>
      </div>
      {speaker.role === 'foldback' && model && (
        <p className="foldback-note" role="note">
          Foldback is a stage monitor for the performers, so it is left out of the sound map and the listener levels.
          On stage it gives {splAtDistance(model.sensitivityDb, speaker.powerW, 1).toFixed(0)} dB at 1 m and{' '}
          {splAtDistance(model.sensitivityDb, speaker.powerW, 2).toFixed(0)} dB at 2 m.
        </p>
      )}
      {overRating && model && (
        <p className="over-rating" role="status">
          <AlertTriangle size={16} aria-hidden="true" /> {speaker.powerW} W is above the {model.powerContinuousW} W
          rating of the {model.model}.
        </p>
      )}
      <div className="field-row">
        <NumberField
          label="Across"
          unit="m"
          value={speaker.x}
          decimals={1}
          step={0.1}
          onCommit={(x) => dispatch({ type: 'moveSpeaker', id, x, y: speaker.y })}
        />
        <NumberField
          label="Down"
          unit="m"
          value={speaker.y}
          decimals={1}
          step={0.1}
          onCommit={(y) => dispatch({ type: 'moveSpeaker', id, x: speaker.x, y })}
        />
      </div>
      <div className="field-row">
        <NumberField
          label="Angle"
          unit="°"
          value={speaker.angleDeg}
          decimals={0}
          step={5}
          onCommit={(angleDeg) => dispatch({ type: 'setAngle', id, angleDeg })}
        />
        <label className="field">
          <span>Role</span>
          <select
            value={speaker.role}
            onChange={(e) => dispatch({ type: 'setRole', id, role: e.target.value as Role })}
          >
            <option value="main">Main</option>
            <option value="delay">Delay</option>
            <option value="foldback">Foldback</option>
          </select>
        </label>
      </div>
      <label className="field view-field">
        <span>Mounting</span>
        <select
          value={speaker.mount}
          onChange={(e) => dispatch({ type: 'setMount', id, mount: e.target.value as 'stand' | 'flown' })}
        >
          <option value="stand">On a stand</option>
          <option value="flown">Flown from the roof</option>
        </select>
      </label>
      <p className="hint">0° faces down the room, away from the stage. Angles turn clockwise. Drag the blue dotted circle, or press [ and ], to turn it.</p>
      <label className="field view-field">
        <span>View</span>
        <select
          value={speaker.view}
          onChange={(e) => dispatch({ type: 'setView', id, view: e.target.value as SpeakerView })}
        >
          <option value="path">Show sound path</option>
          <option value="plain">Plain</option>
        </select>
      </label>
      <button type="button" className="danger" onClick={() => dispatch({ type: 'removeSpeaker', id })}>
        <Trash2 size={16} aria-hidden="true" /> Remove speaker
      </button>
    </aside>
  )
}
