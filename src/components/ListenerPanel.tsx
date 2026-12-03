import type { Dispatch } from 'react'
import { Trash2, User } from 'lucide-react'
import { comfortBand, levelsAtListener, type ComfortBand } from '../acoustics/listener'
import type { Action, RoomState } from '../room/room'
import { listenerLabel, speakerLabel } from '../room/room'
import { speakerSources } from '../room/sources'
import type { SpeakerModel } from '../speakers/library'
import { LIMIT_DB, TARGET_DB } from './soundMapLevels'

interface Props {
  state: RoomState
  dispatch: Dispatch<Action>
  models: SpeakerModel[]
}

/** The comfort bar runs from 60 dB to 120 dB. */
const BAR_MIN_DB = 60
const BAR_MAX_DB = 120

const BAND_TEXT: Record<ComfortBand, string> = {
  comfortable: 'Comfortable',
  loud: 'Loud: above the 95 dB target',
  'too-loud': 'Too loud: above the 100 dB limit',
}

function barPercent(db: number): number {
  return Math.min(100, Math.max(0, ((db - BAR_MIN_DB) / (BAR_MAX_DB - BAR_MIN_DB)) * 100))
}

/** Green up to the target, amber up to the limit, red above. */
const BAR_GRADIENT = `linear-gradient(to right, #2e9e4f 0%, #2e9e4f ${barPercent(TARGET_DB) - 4}%, #f0b429 ${barPercent(TARGET_DB)}%, #f0b429 ${barPercent(LIMIT_DB)}%, #d32f2f ${barPercent(LIMIT_DB) + 4}%, #d32f2f 100%)`

/** The sidebar listing each listener and what they hear. */
export function ListenerPanel({ state, dispatch, models }: Props) {
  const { listeners, speakers } = state
  const sources = speakerSources(speakers, models)

  return (
    <aside className="side-panel listeners" aria-label="Listeners">
      <h2>Listeners</h2>
      {listeners.length === 0 && (
        <p className="hint">Use Add listener in the toolbar to place a person, then drag them around the room. Click a person and press Delete to remove them.</p>
      )}
      <ul className="listener-list">
        {listeners.map((l) => {
          const label = listenerLabel(listeners, l.id)
          const { perSpeakerDb, combinedDb } = levelsAtListener(
            l,
            sources.map((s) => s.source),
          )
          const band = combinedDb === null ? null : comfortBand(combinedDb, TARGET_DB, LIMIT_DB)
          const selected = state.selectedId === l.id
          return (
            <li key={l.id} className={`listener-card${selected ? ' selected' : ''}`}>
              <button
                type="button"
                className="listener-head"
                aria-pressed={selected}
                onClick={() => dispatch({ type: 'select', id: l.id })}
              >
                <User size={18} aria-hidden="true" />
                <span>
                  <strong>{label}</strong>
                  <small>
                    {l.x.toFixed(1)} m across, {l.y.toFixed(1)} m down
                  </small>
                </span>
                <span className="listener-level">{combinedDb === null ? '–' : `${combinedDb.toFixed(0)} dB`}</span>
              </button>

              {combinedDb !== null && band && (
                <>
                  <div
                    className="comfort-bar"
                    style={{ background: BAR_GRADIENT }}
                    role="meter"
                    aria-label={`${label} level`}
                    aria-valuemin={BAR_MIN_DB}
                    aria-valuemax={BAR_MAX_DB}
                    aria-valuenow={Math.round(combinedDb)}
                    aria-valuetext={`${combinedDb.toFixed(0)} dB, ${BAND_TEXT[band]}`}
                  >
                    <span className="comfort-marker" style={{ left: `${barPercent(combinedDb)}%` }} />
                  </div>
                  <div className="comfort-scale" aria-hidden="true">
                    <span>{BAR_MIN_DB}</span>
                    <span>{BAR_MAX_DB} dB</span>
                  </div>
                  <p className={`comfort-text ${band}`}>{BAND_TEXT[band]}</p>
                </>
              )}

              {sources.length === 0 ? (
                <p className="hint">No speakers yet, so nothing is heard.</p>
              ) : (
                <table className="per-speaker">
                  <tbody>
                    {sources.map((s, i) => (
                      <tr key={s.speakerId}>
                        <td>{speakerLabel(speakers, s.speakerId)}</td>
                        <td>{perSpeakerDb[i].toFixed(0)} dB</td>
                      </tr>
                    ))}
                    <tr className="total">
                      <td>Combined</td>
                      <td>{combinedDb === null ? '–' : `${combinedDb.toFixed(0)} dB`}</td>
                    </tr>
                  </tbody>
                </table>
              )}

              <button
                type="button"
                className="danger small"
                onClick={() => dispatch({ type: 'removeListener', id: l.id })}
              >
                <Trash2 size={14} aria-hidden="true" /> Remove {label}
              </button>
            </li>
          )
        })}
      </ul>
      {listeners.length > 0 && (
        <p className="hint">
          Free field: no reflections, so real levels at the back will be a little higher. The bar is green up to the{' '}
          {TARGET_DB} dB target, amber up to the {LIMIT_DB} dB limit and red above it.
        </p>
      )}
    </aside>
  )
}
