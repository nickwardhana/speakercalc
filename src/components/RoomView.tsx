import { useRef, useState, type Dispatch, type KeyboardEvent, type PointerEvent } from 'react'
import type { Action, PlacedSpeaker, RoomState } from '../room/room'
import { speakerLabel, stageRect } from '../room/room'

interface Props {
  state: RoomState
  dispatch: Dispatch<Action>
}

/** How far one arrow-key press moves a speaker, in metres. Shift moves ten times as far. */
const NUDGE_M = 0.1

/**
 * Top-down plan of the room, drawn with SVG in metres: one SVG unit is
 * one metre, and the browser scales the drawing to fit. Mouse positions
 * are turned back into metres with the SVG's own transform.
 */
export function RoomView({ state, dispatch }: Props) {
  const { room, speakers, selectedId } = state
  const svgRef = useRef<SVGSVGElement>(null)
  const [dragId, setDragId] = useState<string | null>(null)

  const W = room.widthM
  const L = room.lengthM
  const big = Math.max(W, L)
  const font = big / 40
  const margin = font * 4
  const gridStep = big <= 30 ? 1 : 5
  const labelStep = big <= 30 ? 5 : 10
  const mark = big / 40
  const stage = stageRect(room)

  function toMetres(e: PointerEvent): { x: number; y: number } | null {
    const svg = svgRef.current
    const ctm = svg?.getScreenCTM()
    if (!svg || !ctm) return null
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse())
    return { x: p.x, y: p.y }
  }

  function startDrag(e: PointerEvent<SVGGElement>, s: PlacedSpeaker) {
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    dispatch({ type: 'select', id: s.id })
    setDragId(s.id)
  }

  function drag(e: PointerEvent) {
    if (!dragId) return
    const p = toMetres(e)
    if (p) dispatch({ type: 'moveSpeaker', id: dragId, ...p })
  }

  function onSpeakerKey(e: KeyboardEvent, s: PlacedSpeaker) {
    const step = e.shiftKey ? NUDGE_M * 10 : NUDGE_M
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    }
    const move = moves[e.key]
    if (move) {
      e.preventDefault()
      dispatch({ type: 'nudgeSpeaker', id: s.id, dx: move[0], dy: move[1] })
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault()
      dispatch({ type: 'removeSpeaker', id: s.id })
    }
  }

  const gridLines = []
  for (let x = gridStep; x < W; x += gridStep) {
    gridLines.push(<line key={`gx${x}`} x1={x} y1={0} x2={x} y2={L} />)
  }
  for (let y = gridStep; y < L; y += gridStep) {
    gridLines.push(<line key={`gy${y}`} x1={0} y1={y} x2={W} y2={y} />)
  }

  const scaleLabels = []
  for (let x = 0; x <= W; x += labelStep) {
    scaleLabels.push(
      <text key={`lx${x}`} x={x} y={L + font * 1.4} textAnchor="middle" fontSize={font * 0.8}>
        {x}
      </text>,
    )
  }
  for (let y = 0; y <= L; y += labelStep) {
    scaleLabels.push(
      <text key={`ly${y}`} x={-font * 0.6} y={y + font * 0.3} textAnchor="end" fontSize={font * 0.8}>
        {y}
      </text>,
    )
  }

  return (
    <section className="room-panel" aria-label="Room plan">
      <svg
        ref={svgRef}
        className="room"
        viewBox={`${-margin} ${-margin} ${W + margin * 2} ${L + margin * 2}`}
        onPointerMove={drag}
        onPointerUp={() => setDragId(null)}
        onPointerCancel={() => setDragId(null)}
        onPointerDown={() => dispatch({ type: 'select', id: null })}
      >
        <rect className="room-floor" x={0} y={0} width={W} height={L} />
        <g className="grid">{gridLines}</g>
        <rect className="stage" x={stage.x} y={stage.y} width={stage.width} height={stage.height} />
        <text
          className="stage-label"
          x={stage.x + stage.width / 2}
          y={stage.y + stage.height / 2}
          textAnchor="middle"
          dominantBaseline="middle"
          fontSize={font}
        >
          Stage
        </text>
        <rect className="room-walls" x={0} y={0} width={W} height={L} />

        <g className="scale">{scaleLabels}</g>
        <text className="dimension" x={W / 2} y={-font * 1.2} textAnchor="middle" fontSize={font}>
          {W.toFixed(1)} m
        </text>
        <text
          className="dimension"
          x={W + font * 1.6}
          y={L / 2}
          textAnchor="middle"
          fontSize={font}
          transform={`rotate(90 ${W + font * 1.6} ${L / 2})`}
        >
          {L.toFixed(1)} m
        </text>

        {speakers.map((s) => {
          const label = speakerLabel(speakers, s.id)
          const selected = s.id === selectedId
          return (
            <g
              key={s.id}
              className={`speaker ${s.role}${selected ? ' selected' : ''}`}
              transform={`translate(${s.x} ${s.y})`}
              tabIndex={0}
              role="button"
              aria-label={`${label} at ${s.x.toFixed(1)} m across, ${s.y.toFixed(1)} m down, facing ${s.angleDeg.toFixed(0)} degrees`}
              aria-pressed={selected}
              onPointerDown={(e) => startDrag(e, s)}
              onFocus={() => dispatch({ type: 'select', id: s.id })}
              onKeyDown={(e) => onSpeakerKey(e, s)}
            >
              <g transform={`rotate(${s.angleDeg})`}>
                <line className="aim" x1={0} y1={0} x2={0} y2={mark * 2.2} />
                <path className="aim-head" d={`M ${-mark * 0.4} ${mark * 1.7} L 0 ${mark * 2.4} L ${mark * 0.4} ${mark * 1.7} Z`} />
              </g>
              {selected && <circle className="halo" r={mark * 1.3} />}
              {s.role === 'main' ? (
                <rect className="body" x={-mark / 2} y={-mark / 2} width={mark} height={mark} />
              ) : (
                <path className="body" d={`M 0 ${-mark * 0.7} L ${mark * 0.7} 0 L 0 ${mark * 0.7} L ${-mark * 0.7} 0 Z`} />
              )}
              <text className="speaker-label" y={-mark * 1.1} textAnchor="middle" fontSize={font * 0.8}>
                {label}
              </text>
            </g>
          )
        })}
      </svg>
      <p className="legend">
        <span className="key main" aria-hidden="true" /> Main speaker (red square)
        <span className="key delay" aria-hidden="true" /> Delay speaker (dark diamond)
        <span className="grid-note">Grid: {gridStep} m</span>
      </p>
    </section>
  )
}
