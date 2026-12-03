import type { Dispatch } from 'react'
import { Building2, Square, Theater, Trophy, type LucideIcon } from 'lucide-react'
import type { Action, Room } from '../room/room'
import { VENUES, type VenueId } from '../room/venues'

interface Props {
  room: Room
  dispatch: Dispatch<Action>
}

const ICONS: Record<VenueId, LucideIcon> = {
  hall: Square,
  'small-auditorium': Theater,
  'big-auditorium': Building2,
  stadium: Trophy,
}

/** Pick the venue. The stage, speakers, listeners and settings are kept. */
export function VenuePanel({ room, dispatch }: Props) {
  return (
    <section className="side-panel venues" aria-label="Venue">
      <h2>Venue</h2>
      <ul className="model-list">
        {VENUES.map((v) => {
          const Icon = ICONS[v.id]
          const selected = v.id === room.venueId
          return (
            <li key={v.id}>
              <button
                type="button"
                className={`model${selected ? ' selected' : ''}`}
                aria-pressed={selected}
                onClick={() => dispatch({ type: 'setVenue', venueId: v.id })}
              >
                <Icon size={20} aria-hidden="true" />
                <span>
                  <strong>{v.name}</strong>
                  <small>
                    {v.widthM} × {v.lengthM} m. {v.description}
                  </small>
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      <p className="hint">
        Changing venue keeps your stage, speakers, listeners and settings, in the same place relative to the stage.
        Seats are drawn only; levels still use the floor-plan distances.
      </p>
    </section>
  )
}
