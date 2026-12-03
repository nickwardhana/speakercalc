import type { Point } from '../acoustics/geometry'
import type { Action, Mount, Role } from '../room/room'
import { PROP_INFO, type PropKind } from '../room/props'
import type { SpeakerModel } from '../speakers/library'

/** Something chosen from a menu that is waiting for a click on the plan to say where it goes. */
export type Placing =
  { what: 'speaker'; role: Role; mount: Mount } | { what: 'listener' } | { what: 'prop'; kind: PropKind }

/** True when two menu choices are the same thing, so its button can show as pressed. */
export function samePlacing(a: Placing | null, b: Placing): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

/** The add action for a choice, at a spot or (with no spot) in its usual place. */
export function placingAction(p: Placing, model: SpeakerModel | undefined, at?: Point): Action | null {
  switch (p.what) {
    case 'speaker':
      return model ? { type: 'addSpeaker', role: p.role, model, mount: p.mount, at } : null
    case 'listener':
      return { type: 'addListener', at }
    case 'prop':
      return { type: 'addProp', kind: p.kind, at }
  }
}

const ROLE_NAMES: Record<Role, string> = { main: 'main speaker', delay: 'delay speaker', foldback: 'foldback' }

/** A plain name for the hint, such as "flown main speaker" or "drum kit". */
export function placingName(p: Placing): string {
  switch (p.what) {
    case 'speaker':
      return `${p.mount === 'flown' ? 'flown ' : ''}${ROLE_NAMES[p.role]}`
    case 'listener':
      return 'listener'
    case 'prop':
      return PROP_INFO[p.kind].name
  }
}
