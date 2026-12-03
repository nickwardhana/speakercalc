import type { Dispatch } from 'react'
import { Box, Layers, Plus, Speaker, Square, UserPlus } from 'lucide-react'
import type { Action, Room } from '../room/room'
import { samePlacing, type Placing } from './placing'
import { NumberField } from './NumberField'

interface Props {
  room: Room
  dispatch: Dispatch<Action>
  /** The menu choice waiting for a click on the plan, if any. */
  placing: Placing | null
  /** Choose something to add; it is placed with the next click on the plan. */
  onChoose: (p: Placing) => void
  /** False when no library model is chosen. */
  canAdd: boolean
  showSoundMap: boolean
  onToggleSoundMap: () => void
  /** Which picture of the room is shown: the 2D plan or the 3D view. */
  view: '2d' | '3d'
  onViewChange: (view: '2d' | '3d') => void
}

export function Toolbar({
  room,
  dispatch,
  placing,
  onChoose,
  canAdd,
  showSoundMap,
  onToggleSoundMap,
  view,
  onViewChange,
}: Props) {
  return (
    <header className="toolbar">
      <h1>
        <Speaker size={24} aria-hidden="true" /> Speaker Planner
      </h1>
      <div className="toolbar-actions">
        <button
          type="button"
          className={
            samePlacing(placing, { what: 'speaker', role: 'main', mount: 'stand' }) ? 'primary toggle on' : 'primary'
          }
          aria-pressed={samePlacing(placing, { what: 'speaker', role: 'main', mount: 'stand' })}
          disabled={!canAdd}
          onClick={() => onChoose({ what: 'speaker', role: 'main', mount: 'stand' })}
        >
          <Plus size={16} aria-hidden="true" /> Add main speaker
        </button>
        <button
          type="button"
          className={samePlacing(placing, { what: 'speaker', role: 'delay', mount: 'stand' }) ? 'toggle on' : ''}
          aria-pressed={samePlacing(placing, { what: 'speaker', role: 'delay', mount: 'stand' })}
          disabled={!canAdd}
          onClick={() => onChoose({ what: 'speaker', role: 'delay', mount: 'stand' })}
        >
          <Plus size={16} aria-hidden="true" /> Add delay speaker
        </button>
        <button
          type="button"
          className={samePlacing(placing, { what: 'speaker', role: 'foldback', mount: 'stand' }) ? 'toggle on' : ''}
          aria-pressed={samePlacing(placing, { what: 'speaker', role: 'foldback', mount: 'stand' })}
          disabled={!canAdd}
          onClick={() => onChoose({ what: 'speaker', role: 'foldback', mount: 'stand' })}
        >
          <Plus size={16} aria-hidden="true" /> Add foldback
        </button>
        <button
          type="button"
          className={placing?.what === 'listener' ? 'toggle on' : ''}
          aria-pressed={placing?.what === 'listener'}
          onClick={() => onChoose({ what: 'listener' })}
        >
          <UserPlus size={16} aria-hidden="true" /> Add listener
        </button>
        <button
          type="button"
          aria-pressed={showSoundMap}
          className={showSoundMap ? 'toggle on' : 'toggle'}
          onClick={onToggleSoundMap}
        >
          <Layers size={16} aria-hidden="true" /> dB lines {showSoundMap ? 'on' : 'off'}
        </button>
        <div className="view-switch" role="group" aria-label="Room view">
          <button
            type="button"
            aria-pressed={view === '2d'}
            className={view === '2d' ? 'toggle on' : 'toggle'}
            onClick={() => onViewChange('2d')}
          >
            <Square size={16} aria-hidden="true" /> 2D plan
          </button>
          <button
            type="button"
            aria-pressed={view === '3d'}
            className={view === '3d' ? 'toggle on' : 'toggle'}
            onClick={() => onViewChange('3d')}
          >
            <Box size={16} aria-hidden="true" /> 3D view
          </button>
        </div>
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
