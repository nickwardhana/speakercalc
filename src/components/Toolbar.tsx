import type { Dispatch } from 'react'
import { Layers, Plus, Speaker, UserPlus } from 'lucide-react'
import type { Action, Role, Room } from '../room/room'
import { NumberField } from './NumberField'

interface Props {
  room: Room
  dispatch: Dispatch<Action>
  /** Place a speaker of the model chosen in the library. */
  onAdd: (role: Role) => void
  /** False when no library model is chosen. */
  canAdd: boolean
  showSoundMap: boolean
  onToggleSoundMap: () => void
}

export function Toolbar({ room, dispatch, onAdd, canAdd, showSoundMap, onToggleSoundMap }: Props) {
  return (
    <header className="toolbar">
      <h1>
        <Speaker size={24} aria-hidden="true" /> Speaker Planner
      </h1>
      <div className="toolbar-actions">
        <button type="button" className="primary" disabled={!canAdd} onClick={() => onAdd('main')}>
          <Plus size={16} aria-hidden="true" /> Add main speaker
        </button>
        <button type="button" disabled={!canAdd} onClick={() => onAdd('delay')}>
          <Plus size={16} aria-hidden="true" /> Add delay speaker
        </button>
        <button type="button" onClick={() => dispatch({ type: 'addListener' })}>
          <UserPlus size={16} aria-hidden="true" /> Add listener
        </button>
        <button type="button" aria-pressed={showSoundMap} className={showSoundMap ? 'toggle on' : 'toggle'} onClick={onToggleSoundMap}>
          <Layers size={16} aria-hidden="true" /> Sound map {showSoundMap ? 'on' : 'off'}
        </button>
        <NumberField
          label="Width"
          unit="m"
          value={room.widthM}
          decimals={1}
          step={1}
          onCommit={(widthM) => dispatch({ type: 'resizeRoom', widthM, lengthM: room.lengthM })}
        />
        <NumberField
          label="Length"
          unit="m"
          value={room.lengthM}
          decimals={1}
          step={1}
          onCommit={(lengthM) => dispatch({ type: 'resizeRoom', widthM: room.widthM, lengthM })}
        />
      </div>
    </header>
  )
}
