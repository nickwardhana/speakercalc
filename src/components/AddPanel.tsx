import type { Dispatch } from 'react'
import { samePlacing, type Placing } from './placing'
import {
  Anchor,
  Armchair,
  Blinds,
  Box,
  Drum,
  Guitar,
  Mic,
  Monitor,
  Piano,
  SlidersHorizontal,
  SquareStack,
  Speaker,
  Trash2,
  type LucideIcon,
} from 'lucide-react'
import { levelsAtListener } from '../acoustics/listener'
import type { Action, RoomState } from '../room/room'
import { DEFAULT_SEATS, PROP_INFO, propLabel, seatCount, type PropKind, type SeatLayout } from '../room/props'
import { speakerSources } from '../room/sources'
import type { SpeakerModel } from '../speakers/library'
import { NumberField } from './NumberField'

interface Props {
  state: RoomState
  dispatch: Dispatch<Action>
  models: SpeakerModel[]
  /** Hang a speaker of the model chosen in the library. */
  /** The menu choice waiting for a click on the plan, if any. */
  placing: Placing | null
  /** Choose something to add; it is placed with the next click on the plan. */
  onChoose: (p: Placing) => void
  canAddFlown: boolean
}

const PROP_ICONS: Record<PropKind, LucideIcon> = {
  drums: Drum,
  keyboard: Piano,
  'guitar-amp': Guitar,
  'bass-amp': Box,
  'mic-stand': Mic,
  curtain: Blinds,
  screen: Monitor,
  'foh-box': Box,
  'foh-desk': SlidersHorizontal,
  riser: SquareStack,
  'seat-rows': Armchair,
}

const GROUPS: { title: string; kinds: PropKind[] }[] = [
  { title: 'Instruments', kinds: ['drums', 'keyboard', 'guitar-amp', 'bass-amp', 'mic-stand'] },
  { title: 'Staging', kinds: ['riser', 'curtain', 'screen'] },
  { title: 'Seating', kinds: ['seat-rows'] },
  { title: 'Front of house', kinds: ['foh-box', 'foh-desk'] },
]

/** The right-hand "Add to room" menu: flown speakers, instruments, staging and FOH gear. */
export function AddPanel({ state, dispatch, models, placing, onChoose, canAddFlown }: Props) {
  const { props, selectedId } = state
  const selected = props.find((p) => p.id === selectedId)
  const sources = speakerSources(state.speakers, models).map((s) => s.source)

  return (
    <section className="side-panel add-panel" aria-label="Add to room">
      <h2>Add to room</h2>
      <h3>Flown speakers</h3>
      <div className="add-grid">
        <button
          type="button"
          className={samePlacing(placing, { what: 'speaker', role: 'main', mount: 'flown' }) ? 'toggle on' : ''}
          aria-pressed={samePlacing(placing, { what: 'speaker', role: 'main', mount: 'flown' })}
          disabled={!canAddFlown}
          onClick={() => onChoose({ what: 'speaker', role: 'main', mount: 'flown' })}
        >
          <Anchor size={16} aria-hidden="true" /> Flown main
        </button>
        <button
          type="button"
          className={samePlacing(placing, { what: 'speaker', role: 'delay', mount: 'flown' }) ? 'toggle on' : ''}
          aria-pressed={samePlacing(placing, { what: 'speaker', role: 'delay', mount: 'flown' })}
          disabled={!canAddFlown}
          onClick={() => onChoose({ what: 'speaker', role: 'delay', mount: 'flown' })}
        >
          <Speaker size={16} aria-hidden="true" /> Flown delay
        </button>
      </div>
      {GROUPS.map((g) => (
        <div key={g.title}>
          <h3>{g.title}</h3>
          <div className="add-grid">
            {g.kinds.map((kind) => {
              const Icon = PROP_ICONS[kind]
              return (
                <button
                  key={kind}
                  type="button"
                  className={samePlacing(placing, { what: 'prop', kind }) ? 'toggle on' : ''}
                  aria-pressed={samePlacing(placing, { what: 'prop', kind })}
                  onClick={() => onChoose({ what: 'prop', kind })}
                >
                  <Icon size={16} aria-hidden="true" /> {PROP_INFO[kind].name}
                </button>
              )
            })}
          </div>
        </div>
      ))}
      <p className="hint">
        Pick an item, then click the plan where it should go (Esc cancels). Flown speakers use the model picked in the
        library and count like any main or delay. The other objects are drawings only: they do not block or absorb
        sound. Click one to select it, drag to move it, Delete removes it.
      </p>

      {props.length > 0 && (
        <ul className="object-list">
          {props.map((p) => {
            const Icon = PROP_ICONS[p.kind]
            const isSelected = p.id === selectedId
            const fohLevel = p.kind === 'foh-desk' ? levelsAtListener(p, sources).combinedDb : null
            return (
              <li key={p.id}>
                <button
                  type="button"
                  className={`model${isSelected ? ' selected' : ''}`}
                  aria-pressed={isSelected}
                  onClick={() => dispatch({ type: 'select', id: p.id })}
                >
                  <Icon size={18} aria-hidden="true" />
                  <span>
                    <strong>{propLabel(props, p.id)}</strong>
                    <small>
                      {p.seats
                        ? `${p.seats.rows} rows of ${p.seats.perRow}, ${seatCount(p.seats)} seats`
                        : `${p.widthM.toFixed(1)} × ${p.depthM.toFixed(1)} m, ${p.tallM.toFixed(1)} m tall`}
                      {p.kind === 'foh-desk' &&
                        (fohLevel === null ? ', no speakers yet' : `, ${fohLevel.toFixed(0)} dB at FOH`)}
                    </small>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {selected && (
        <div className="object-editor">
          <h3>{propLabel(props, selected.id)}</h3>
          {selected.kind === 'foh-desk' && (
            <p className="foh-level">
              Level at the mix position:{' '}
              <strong>
                {(() => {
                  const db = levelsAtListener(selected, sources).combinedDb
                  return db === null ? 'no speakers yet' : `${db.toFixed(0)} dB`
                })()}
              </strong>
            </p>
          )}
          {selected.kind === 'seat-rows' ? (
            <SeatFields
              id={selected.id}
              seats={selected.seats ?? DEFAULT_SEATS}
              widthM={selected.widthM}
              depthM={selected.depthM}
              dispatch={dispatch}
            />
          ) : (
            <div className="field-row three">
              <NumberField
                label="Width"
                unit="m"
                value={selected.widthM}
                decimals={1}
                step={0.1}
                onCommit={(widthM) => dispatch({ type: 'setPropSize', id: selected.id, widthM })}
              />
              <NumberField
                label="Depth"
                unit="m"
                value={selected.depthM}
                decimals={1}
                step={0.1}
                onCommit={(depthM) => dispatch({ type: 'setPropSize', id: selected.id, depthM })}
              />
              <NumberField
                label="Tall"
                unit="m"
                value={selected.tallM}
                decimals={1}
                step={0.1}
                onCommit={(tallM) => dispatch({ type: 'setPropSize', id: selected.id, tallM })}
              />
            </div>
          )}
          <div className="field-row">
            <NumberField
              label="Angle"
              unit="°"
              value={selected.angleDeg}
              decimals={0}
              step={5}
              onCommit={(angleDeg) => dispatch({ type: 'setAngle', id: selected.id, angleDeg })}
            />
            <NumberField
              label="Lift"
              unit="m"
              value={selected.heightM}
              decimals={1}
              step={0.1}
              onCommit={(heightM) => dispatch({ type: 'setHeight', id: selected.id, heightM })}
            />
          </div>
          <button type="button" className="danger small" onClick={() => dispatch({ type: 'removeSelected' })}>
            <Trash2 size={14} aria-hidden="true" /> Remove
          </button>
        </div>
      )}
    </section>
  )
}

/** The layout fields for a block of seat rows. Its width and depth follow from them. */
function SeatFields({
  id,
  seats,
  widthM,
  depthM,
  dispatch,
}: {
  id: string
  seats: SeatLayout
  widthM: number
  depthM: number
  dispatch: Dispatch<Action>
}) {
  return (
    <>
      <div className="field-row">
        <NumberField
          label="Rows"
          value={seats.rows}
          decimals={0}
          step={1}
          onCommit={(rows) => dispatch({ type: 'setSeats', id, rows })}
        />
        <NumberField
          label="Seats per row"
          value={seats.perRow}
          decimals={0}
          step={1}
          onCommit={(perRow) => dispatch({ type: 'setSeats', id, perRow })}
        />
      </div>
      <div className="field-row three">
        <NumberField
          label="Row spacing"
          unit="m"
          value={seats.rowSpacingM}
          decimals={2}
          step={0.05}
          onCommit={(rowSpacingM) => dispatch({ type: 'setSeats', id, rowSpacingM })}
        />
        <NumberField
          label="Seat width"
          unit="m"
          value={seats.seatWidthM}
          decimals={2}
          step={0.05}
          onCommit={(seatWidthM) => dispatch({ type: 'setSeats', id, seatWidthM })}
        />
        <NumberField
          label="Rise per row"
          unit="m"
          value={seats.riseM}
          decimals={2}
          step={0.05}
          onCommit={(riseM) => dispatch({ type: 'setSeats', id, riseM })}
        />
      </div>
      <p className="hint">
        {seatCount(seats)} seats, {widthM.toFixed(1)} × {depthM.toFixed(1)} m. Rise 0 m is a flat floor.
      </p>
    </>
  )
}
