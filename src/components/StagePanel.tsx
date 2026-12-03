import type { Dispatch } from 'react'
import type { Action, Room } from '../room/room'
import { STAGE_LIMITS, stageRect } from '../room/room'
import { NumberField } from './NumberField'

interface Props {
  room: Room
  dispatch: Dispatch<Action>
}

/** Stage size: width, depth and height. The handles on the plan change the same values. */
export function StagePanel({ room, dispatch }: Props) {
  const { stage } = room
  const shown = stageRect(room)
  const shrunk = shown.width < stage.widthM || shown.height < stage.depthM
  return (
    <section className="side-panel stage-panel" aria-label="Stage">
      <h2>Stage</h2>
      <div className="field-row three">
        <NumberField
          label="Width"
          unit="m"
          value={stage.widthM}
          decimals={1}
          step={0.5}
          onCommit={(widthM) => dispatch({ type: 'setStage', widthM })}
        />
        <NumberField
          label="Depth"
          unit="m"
          value={stage.depthM}
          decimals={1}
          step={0.5}
          onCommit={(depthM) => dispatch({ type: 'setStage', depthM })}
        />
        <NumberField
          label="Height"
          unit="m"
          value={stage.heightM}
          decimals={1}
          step={0.1}
          onCommit={(heightM) => dispatch({ type: 'setStage', heightM })}
        />
      </div>
      {shrunk && <p className="hint">The stage is bigger than the room, so it is drawn shrunk to fit.</p>}
      <p className="hint">
        Or drag the small squares on the stage edges in the plan. Width and depth: {STAGE_LIMITS.minM} to{' '}
        {STAGE_LIMITS.maxM} m. Height: 0 to {STAGE_LIMITS.maxHeightM} m, used by the 3D view only.
      </p>
    </section>
  )
}
