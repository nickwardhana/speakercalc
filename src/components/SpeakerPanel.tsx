import type { Dispatch } from 'react'
import { Trash2 } from 'lucide-react'
import type { Action, Role, RoomState, SpeakerView } from '../room/room'
import { speakerLabel } from '../room/room'
import { NumberField } from './NumberField'

interface Props {
  state: RoomState
  dispatch: Dispatch<Action>
}

export function SpeakerPanel({ state, dispatch }: Props) {
  const speaker = state.speakers.find((s) => s.id === state.selectedId)

  if (!speaker) {
    return (
      <aside className="side-panel">
        <h2>Speakers</h2>
        {state.speakers.length === 0 ? (
          <p>Add a main or delay speaker from the toolbar, then drag it into place.</p>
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

  return (
    <aside className="side-panel">
      <h2>Selected: {speakerLabel(state.speakers, id)}</h2>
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
          </select>
        </label>
      </div>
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
