import type { Dispatch } from 'react'
import { Plus, Speaker } from 'lucide-react'
import type { Action, Room } from '../room/room'
import { NumberField } from './NumberField'

interface Props {
  room: Room
  dispatch: Dispatch<Action>
}

export function Toolbar({ room, dispatch }: Props) {
  return (
    <header className="toolbar">
      <h1>
        <Speaker size={24} aria-hidden="true" /> Speaker Planner
      </h1>
      <div className="toolbar-actions">
        <button type="button" className="primary" onClick={() => dispatch({ type: 'addSpeaker', role: 'main' })}>
          <Plus size={16} aria-hidden="true" /> Add main speaker
        </button>
        <button type="button" onClick={() => dispatch({ type: 'addSpeaker', role: 'delay' })}>
          <Plus size={16} aria-hidden="true" /> Add delay speaker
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
