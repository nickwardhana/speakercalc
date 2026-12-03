import {
  useCallback,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type FocusEvent,
  type KeyboardEvent,
  type PointerEvent,
} from 'react'
import type { Action, PlacedSpeaker, RoomState, SpeakerView } from '../room/room'
import {
  DEFAULT_COVERAGE_DEG,
  STAGE_LIMITS,
  angleTowards,
  beamEdges,
  inBeam,
  listenerLabel,
  speakerLabel,
  stageRect,
} from '../room/room'
import type { Listener } from '../room/room'
import { canStandOn, propLabel, seatCount, type Prop } from '../room/props'
import { PropShape } from './PropShape'
import { speakerSources } from '../room/sources'
import { combinedLevelAt } from '../acoustics/soundMap'
import type { SpeakerModel } from '../speakers/library'
import { PersonStanding } from 'lucide-react'
import { SpeakerDrawing } from './SpeakerDrawing'
import { SoundMapLayer, soundMapCellM } from './SoundMapLayer'
import { arcPoint, pitchRect, seatingArcs, seatingZones, type SeatingArc, type SeatingZone } from '../room/venues'
import type { Source } from '../acoustics/soundMap'
import type { Point } from '../acoustics/geometry'
import { placingName, type Placing } from './placing'

interface Props {
  state: RoomState
  dispatch: Dispatch<Action>
  models: SpeakerModel[]
  /** Shade the room by the combined level from every speaker. */
  showSoundMap: boolean
  /** A menu choice waiting for a click on the plan to say where it goes. */
  placing: Placing | null
  onPlace: (at: Point) => void
  onCancelPlace: () => void
}

/**
 * A standing man, like the figure on a toilet sign, 2 units tall and
 * centred on the listener's spot: shoulders and arms, then two legs.
 * The head is a separate circle.
 */
const PERSON_PATH =
  'M -0.3 -0.52 H 0.3 Q 0.42 -0.52 0.42 -0.4 V 0.08 Q 0.42 0.14 0.36 0.14 H 0.32 Q 0.27 0.14 0.27 0.08 V -0.26 H 0.23 V 0.96 Q 0.23 1 0.19 1 H 0.06 Q 0.02 1 0.02 0.96 V 0.22 H -0.02 V 0.96 Q -0.02 1 -0.06 1 H -0.19 Q -0.23 1 -0.23 0.96 V -0.26 H -0.27 V 0.08 Q -0.27 0.14 -0.32 0.14 H -0.36 Q -0.42 0.14 -0.42 0.08 V -0.4 Q -0.42 -0.52 -0.3 -0.52 Z'

/** How big the person figure is: half its height, in units of the speaker mark size. */
const PERSON_SCALE = 1.4

/** The speaker picture on the plan, in units of the mark size (the same 3 : 5 shape as the library drawing). */
const SPEAKER_PIC_W = 1.2
const SPEAKER_PIC_H = 2

/** Sound waves leave each speaker every this many seconds. */
const WAVE_PERIOD_S = 5
/** Each burst is this many rings, a little apart. */
const WAVE_RINGS = 3

/** Lines across a seating block, one every few rows, running parallel to its front edge. */
function seatRows(z: SeatingZone): { x1: number; y1: number; x2: number; y2: number }[] {
  const across = z.highSide === 'top' || z.highSide === 'bottom'
  const depth = across ? z.height : z.width
  const step = z.rowDepthM * 2
  const lines = []
  for (let d = step; d < depth - 1e-9; d += step) {
    lines.push(
      across
        ? { x1: z.x, y1: z.y + d, x2: z.x + z.width, y2: z.y + d }
        : { x1: z.x + d, y1: z.y, x2: z.x + d, y2: z.y + z.height },
    )
  }
  return lines
}

/** An SVG path for part of a ring: radius r0 to r1 between the arc's two angles. */
function arcBandPath(arc: SeatingArc, r0: number, r1: number): string {
  const a = arcPoint(arc, r0, arc.fromDeg)
  const b = arcPoint(arc, r0, arc.toDeg)
  const c = arcPoint(arc, r1, arc.toDeg)
  const d = arcPoint(arc, r1, arc.fromDeg)
  const large = arc.toDeg - arc.fromDeg > 180 ? 1 : 0
  return `M ${a.x} ${a.y} A ${r0} ${r0} 0 ${large} 1 ${b.x} ${b.y} L ${c.x} ${c.y} A ${r1} ${r1} 0 ${large} 0 ${d.x} ${d.y} Z`
}

/** An SVG path for one curved row line at radius r. */
function arcLinePath(arc: SeatingArc, r: number): string {
  const a = arcPoint(arc, r, arc.fromDeg)
  const b = arcPoint(arc, r, arc.toDeg)
  return `M ${a.x} ${a.y} A ${r} ${r} 0 ${arc.toDeg - arc.fromDeg > 180 ? 1 : 0} 1 ${b.x} ${b.y}`
}

/** How far one arrow-key press moves a speaker, in metres. Shift moves ten times as far. */
const NUDGE_M = 0.1
/** How far one [ or ] press turns a speaker, in degrees. */
const TURN_STEP_DEG = 5
/** Snap used while dragging the rotate handle with Shift held, in degrees. */
const SNAP_DEG = 15

const VIEW_OPTIONS: { view: SpeakerView; label: string }[] = [
  { view: 'path', label: 'Show sound path' },
  { view: 'plain', label: 'Plain' },
]

/**
 * Top-down plan of the room, drawn with SVG in metres: one SVG unit is
 * one metre, and the browser scales the drawing to fit. Mouse positions
 * are turned back into metres with the SVG's own transform.
 */
export function RoomView({ state, dispatch, models, showSoundMap, placing, onPlace, onCancelPlace }: Props) {
  const { room, speakers, listeners, props, selectedId } = state
  const svgRef = useRef<SVGSVGElement>(null)
  const [dragId, setDragId] = useState<string | null>(null)
  /** The speaker being turned with its rotate handle (the blue dotted circle). */
  const [rotateId, setRotateId] = useState<string | null>(null)
  /** The speaker whose view menu is open, because the mouse is over it or it has keyboard focus. */
  const [menuId, setMenuId] = useState<string | null>(null)
  /** The stage edge being dragged: its side edges change the width, its front edge the depth. */
  const [stageDrag, setStageDrag] = useState<'width' | 'depth' | null>(null)
  /** The listener being dragged. */
  const [dragListenerId, setDragListenerId] = useState<string | null>(null)
  /** The object (instrument, curtain, screen, FOH gear) being dragged. */
  const [dragPropId, setDragPropId] = useState<string | null>(null)

  const W = room.widthM
  const L = room.lengthM
  const big = Math.max(W, L)
  const font = big / 40
  const margin = font * 4
  const gridStep = big <= 30 ? 1 : 5
  const labelStep = big <= 30 ? 5 : 10
  const mark = big / 40
  const stage = stageRect(room)
  const seats = seatingZones(room.venueId, W, L, stage.y + stage.height)
  const pitch = pitchRect(room.venueId, W, L)
  const seatArcs = seatingArcs(room.venueId, W, L)
  /** Long enough for a beam to reach every wall from anywhere; the clip path trims it. */
  const beamReach = Math.hypot(W, L)
  const modelById = new Map(models.map((m) => [m.id, m]))

  /** Every placed speaker whose model is known, as the sound map needs it. */
  const sources = useMemo<Source[]>(() => speakerSources(speakers, models).map((s) => s.source), [speakers, models])

  /** The beam width for a speaker: its model's horizontal coverage, or the default if the model is unknown. */
  function coverageOf(s: PlacedSpeaker): number {
    return modelById.get(s.modelId)?.coverageHorizontalDeg ?? DEFAULT_COVERAGE_DEG
  }

  /** True for a point inside at least one speaker's sound path, used to place the map's dB labels. */
  const insideAnyBeam = useCallback(
    (p: { x: number; y: number }) => {
      const coverage = new Map(models.map((m) => [m.id, m.coverageHorizontalDeg]))
      return speakers.some(
        (s) => s.role !== 'foldback' && inBeam(s, s.angleDeg, coverage.get(s.modelId) ?? DEFAULT_COVERAGE_DEG, p),
      )
    },
    [speakers, models],
  )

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

  function startListenerDrag(e: PointerEvent<SVGGElement>, l: Listener) {
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    dispatch({ type: 'select', id: l.id })
    setDragListenerId(l.id)
  }

  function startPropDrag(e: PointerEvent<SVGGElement>, p: Prop) {
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    dispatch({ type: 'select', id: p.id })
    setDragPropId(p.id)
  }

  function onPropKey(e: KeyboardEvent, p: Prop) {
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
      dispatch({ type: 'nudgeProp', id: p.id, dx: move[0], dy: move[1] })
    } else if (e.key === '[' || e.key === ']') {
      e.preventDefault()
      dispatch({ type: 'setAngle', id: p.id, angleDeg: p.angleDeg + (e.key === ']' ? TURN_STEP_DEG : -TURN_STEP_DEG) })
    }
  }

  function onListenerKey(e: KeyboardEvent, l: Listener) {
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
      dispatch({ type: 'nudgeListener', id: l.id, dx: move[0], dy: move[1] })
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault()
      dispatch({ type: 'removeListener', id: l.id })
    }
  }

  function startRotate(e: PointerEvent<SVGCircleElement>, s: PlacedSpeaker) {
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    setRotateId(s.id)
  }

  function drag(e: PointerEvent) {
    const p = toMetres(e)
    if (!p) return
    if (rotateId) {
      const s = speakers.find((sp) => sp.id === rotateId)
      if (!s) return
      const snap = e.shiftKey ? SNAP_DEG : 1
      const angle = Math.round(angleTowards(s, p, s.angleDeg) / snap) * snap
      dispatch({ type: 'setAngle', id: s.id, angleDeg: angle })
    } else if (dragId) {
      dispatch({ type: 'moveSpeaker', id: dragId, ...p })
    } else if (dragPropId) {
      dispatch({ type: 'moveProp', id: dragPropId, ...p })
    } else if (dragListenerId) {
      dispatch({ type: 'moveListener', id: dragListenerId, ...p })
    } else if (stageDrag) {
      // The stage stays centred, so a side edge sets half the width. Sizes snap to 0.1 m.
      const snap = (v: number, max: number) =>
        Math.min(Math.max(Math.round(v * 10) / 10, STAGE_LIMITS.minM), Math.min(max, STAGE_LIMITS.maxM))
      if (stageDrag === 'width') dispatch({ type: 'setStage', widthM: snap(Math.abs(p.x - W / 2) * 2, W) })
      else dispatch({ type: 'setStage', depthM: snap(p.y - stage.y, L - stage.y) })
    }
  }

  function startStageDrag(e: PointerEvent<SVGRectElement>, edge: 'width' | 'depth') {
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    dispatch({ type: 'select', id: null })
    setStageDrag(edge)
  }

  function endPointer() {
    setDragId(null)
    setRotateId(null)
    setDragListenerId(null)
    setDragPropId(null)
    setStageDrag(null)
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
    } else if (e.key === '[' || e.key === ']') {
      e.preventDefault()
      const turn = e.key === ']' ? TURN_STEP_DEG : -TURN_STEP_DEG
      dispatch({ type: 'setAngle', id: s.id, angleDeg: s.angleDeg + turn })
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault()
      dispatch({ type: 'removeSpeaker', id: s.id })
    }
  }

  /** Keep the menu open while focus moves between a speaker and its own menu items. */
  function onGroupBlur(e: FocusEvent<SVGGElement>) {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setMenuId(null)
  }

  function beamPath(s: PlacedSpeaker): string {
    const coverage = coverageOf(s)
    if (coverage >= 360) {
      return `M ${s.x - beamReach} ${s.y} a ${beamReach} ${beamReach} 0 1 0 ${beamReach * 2} 0 a ${beamReach} ${beamReach} 0 1 0 ${-beamReach * 2} 0 Z`
    }
    const [a, b] = beamEdges(s.angleDeg, coverage)
    const ax = s.x + a.x * beamReach
    const ay = s.y + a.y * beamReach
    const bx = s.x + b.x * beamReach
    const by = s.y + b.y * beamReach
    const largeArc = coverage > 180 ? 1 : 0
    return `M ${s.x} ${s.y} L ${ax} ${ay} A ${beamReach} ${beamReach} 0 ${largeArc} 1 ${bx} ${by} Z`
  }

  function renderBeam(s: PlacedSpeaker) {
    const [a, b] = beamEdges(s.angleDeg, coverageOf(s))
    const selected = s.id === selectedId
    return (
      <g key={s.id} className={`beam ${s.role}${selected ? ' selected' : ''}`}>
        <path className="beam-fill" d={beamPath(s)} />
        <line className="beam-edge" x1={s.x} y1={s.y} x2={s.x + a.x * beamReach} y2={s.y + a.y * beamReach} />
        <line className="beam-edge" x1={s.x} y1={s.y} x2={s.x + b.x * beamReach} y2={s.y + b.y * beamReach} />
      </g>
    )
  }

  function renderMenu(s: PlacedSpeaker) {
    const itemH = font * 1.5
    const picW = font * 1.8
    const menuW = font * 8 + picW
    const gap = mark * 0.9
    // Open to the right of the speaker, or to the left if it would run off the drawing.
    const right = s.x + gap + menuW <= W + margin
    const left = right ? s.x + gap : s.x - gap - menuW
    const top = s.y - itemH
    return (
      <g className="view-menu" role="menu" aria-label={`View for ${speakerLabel(speakers, s.id)}`}>
        {/* An invisible strip between the speaker and the menu, so the menu stays open as the mouse crosses the gap. */}
        <rect className="menu-bridge" x={right ? s.x : left + menuW} y={top} width={gap} height={itemH * 2} />
        <rect className="menu-bg" x={left} y={top} width={menuW} height={itemH * 2} rx={font * 0.3} />
        <SpeakerDrawing
          modelId={s.modelId}
          x={left + font * 0.3}
          y={top + font * 0.2}
          width={picW - font * 0.3}
          height={itemH * 2 - font * 0.4}
        />
        {VIEW_OPTIONS.map((opt, i) => {
          const y = top + i * itemH
          const checked = s.view === opt.view
          const choose = () => dispatch({ type: 'setView', id: s.id, view: opt.view })
          return (
            <g
              key={opt.view}
              className={`menu-item${checked ? ' checked' : ''}`}
              role="menuitemradio"
              aria-checked={checked}
              tabIndex={0}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={choose}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  choose()
                }
              }}
            >
              <rect
                className="menu-item-bg"
                x={left + picW}
                y={y}
                width={menuW - picW}
                height={itemH}
                rx={font * 0.3}
              />
              <circle className="radio" cx={left + picW + font * 0.8} cy={y + itemH / 2} r={font * 0.32} />
              {checked && (
                <circle className="radio-dot" cx={left + picW + font * 0.8} cy={y + itemH / 2} r={font * 0.16} />
              )}
              <text x={left + picW + font * 1.5} y={y + itemH / 2} dominantBaseline="middle" fontSize={font * 0.75}>
                {opt.label}
              </text>
            </g>
          )
        })}
      </g>
    )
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
      {placing && (
        <p className="place-hint" role="status">
          Click the plan to place: <strong>{placingName(placing)}</strong>
          <button type="button" className="small" onClick={onCancelPlace}>
            Cancel
          </button>
        </p>
      )}
      <svg
        ref={svgRef}
        className={placing ? 'room placing' : 'room'}
        viewBox={`${-margin} ${-margin} ${W + margin * 2} ${L + margin * 2}`}
        onPointerMove={drag}
        onPointerUp={endPointer}
        onPointerCancel={endPointer}
        onPointerDown={() => dispatch({ type: 'select', id: null })}
        onPointerDownCapture={(e) => {
          // While placing, a click anywhere on the plan puts the item there instead of selecting or dragging.
          if (!placing || e.button !== 0) return
          e.stopPropagation()
          e.preventDefault()
          const at = toMetres(e)
          if (at) onPlace(at)
        }}
      >
        <defs>
          <clipPath id="room-clip">
            <rect x={0} y={0} width={W} height={L} />
          </clipPath>
          {/* Every speaker's sound path, so the sound map shows only where the speakers point. */}
          {speakers.map((s) => (
            <clipPath key={s.id} id={`wave-clip-${s.id}`}>
              <path d={beamPath(s)} />
            </clipPath>
          ))}
          {/* The audience speakers' sound paths (not foldback), so the sound map shows only where they point. */}
          <clipPath id="beam-clip">
            {speakers
              .filter((s) => s.role !== 'foldback')
              .map((s) => (
                <path key={s.id} d={beamPath(s)} />
              ))}
          </clipPath>
        </defs>
        <rect className="room-floor" x={0} y={0} width={W} height={L} />
        {showSoundMap && (
          <g clipPath="url(#room-clip)">
            <SoundMapLayer
              widthM={W}
              lengthM={L}
              sources={sources}
              fontM={font}
              clipPathId="beam-clip"
              inside={insideAnyBeam}
            />
          </g>
        )}
        <g className="grid">{gridLines}</g>
        {pitch && (
          <g className="pitch" aria-hidden="true">
            <rect x={pitch.x} y={pitch.y} width={pitch.width} height={pitch.height} />
            <line
              x1={pitch.x}
              y1={pitch.y + pitch.height / 2}
              x2={pitch.x + pitch.width}
              y2={pitch.y + pitch.height / 2}
            />
            <circle
              cx={pitch.x + pitch.width / 2}
              cy={pitch.y + pitch.height / 2}
              r={Math.min(9.15, pitch.width / 4)}
            />
            {/* Penalty areas at both ends. */}
            <rect
              x={pitch.x + pitch.width / 2 - Math.min(20.15, pitch.width / 3)}
              y={pitch.y}
              width={Math.min(40.3, (pitch.width * 2) / 3)}
              height={Math.min(16.5, pitch.height / 6)}
            />
            <rect
              x={pitch.x + pitch.width / 2 - Math.min(20.15, pitch.width / 3)}
              y={pitch.y + pitch.height - Math.min(16.5, pitch.height / 6)}
              width={Math.min(40.3, (pitch.width * 2) / 3)}
              height={Math.min(16.5, pitch.height / 6)}
            />
          </g>
        )}
        <g className="seating" aria-hidden="true">
          {seats.map((z, i) => (
            <g key={i}>
              <rect className="seat-block" x={z.x} y={z.y} width={z.width} height={z.height} />
              {seatRows(z).map((r, j) => (
                <line key={j} className="seat-row" {...r} />
              ))}
            </g>
          ))}
          {seatArcs.map((arc, i) => (
            <g key={`arc${i}`}>
              <path className="seat-block" d={arcBandPath(arc, arc.innerR, arc.outerR)} />
              {Array.from({ length: Math.floor((arc.outerR - arc.innerR) / (arc.rowDepthM * 2)) }, (_, j) => (
                <path
                  key={j}
                  className="seat-row"
                  fill="none"
                  d={arcLinePath(arc, arc.innerR + (j + 1) * arc.rowDepthM * 2)}
                />
              ))}
            </g>
          ))}
        </g>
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
        <text
          className="stage-label"
          x={stage.x + stage.width / 2}
          y={stage.y + stage.height / 2 + font * 1.1}
          textAnchor="middle"
          dominantBaseline="middle"
          fontSize={font * 0.65}
        >
          {stage.width.toFixed(1)} × {stage.height.toFixed(1)} m, {room.stage.heightM.toFixed(1)} m high
        </text>

        {/* Black sound waves spreading from each speaker through its sound path, every few seconds. Drawing only. */}
        <g className="waves" clipPath="url(#room-clip)" aria-hidden="true">
          {speakers.map((s) => (
            <g key={s.id} clipPath={`url(#wave-clip-${s.id})`}>
              <g transform={`translate(${s.x} ${s.y})`}>
                {Array.from({ length: WAVE_RINGS }, (_, i) => (
                  <circle
                    key={i}
                    className="wave"
                    r={beamReach}
                    style={{ animationDuration: `${WAVE_PERIOD_S}s`, animationDelay: `${i * 0.3}s` }}
                  />
                ))}
              </g>
            </g>
          ))}
        </g>

        <g className="beams" clipPath="url(#room-clip)" aria-hidden="true">
          {speakers.filter((s) => s.view === 'path').map(renderBeam)}
        </g>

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

        {/* Objects: instruments, curtains, screens and FOH gear. Drawing only, except the FOH desk's level. */}
        {/* Risers and seats first, so whatever stands on them is drawn on top and can still be clicked. */}
        {[...props]
          .sort((a, b) => Number(canStandOn(b.kind)) - Number(canStandOn(a.kind)))
          .map((p) => {
            const label = propLabel(props, p.id) + (p.seats ? ` · ${seatCount(p.seats)} seats` : '')
            const selected = p.id === selectedId
            const foh = p.kind === 'foh-desk' ? combinedLevelAt(p, sources) : null
            return (
              <g
                key={p.id}
                className={`prop ${p.kind}${selected ? ' selected' : ''}`}
                tabIndex={0}
                role="button"
                aria-label={`${label} at ${p.x.toFixed(1)} m across, ${p.y.toFixed(1)} m down${foh === null ? '' : `, ${foh.toFixed(0)} dB at the mix position`}`}
                aria-pressed={selected}
                onPointerDown={(e) => startPropDrag(e, p)}
                onFocus={() => dispatch({ type: 'select', id: p.id })}
                onKeyDown={(e) => onPropKey(e, p)}
              >
                <g transform={`translate(${p.x} ${p.y}) rotate(${p.angleDeg})`}>
                  <PropShape prop={p} />
                  {selected && (
                    <rect
                      className="prop-halo"
                      x={-p.widthM / 2 - 0.25}
                      y={-p.depthM / 2 - 0.25}
                      width={p.widthM + 0.5}
                      height={p.depthM + 0.5}
                    />
                  )}
                </g>
                <text
                  className="prop-label"
                  x={p.x}
                  y={p.y - Math.max(p.widthM, p.depthM) / 2 - font * 0.4}
                  textAnchor="middle"
                  fontSize={font * 0.6}
                >
                  {label}
                </text>
                {foh !== null && (
                  <text
                    className="listener-level-text"
                    x={p.x}
                    y={p.y + Math.max(p.widthM, p.depthM) / 2 + font * 0.9}
                    textAnchor="middle"
                    fontSize={font * 0.8}
                    strokeWidth={font * 0.25}
                  >
                    FOH {foh.toFixed(0)} dB
                  </text>
                )}
              </g>
            )
          })}

        {/* Stage handles: drag a side edge to change the width, or the front edge to change the depth. */}
        <g className="stage-handles">
          {[
            {
              edge: 'width' as const,
              x: stage.x,
              y: stage.y + stage.height / 2,
              tip: 'Drag to change the stage width',
            },
            {
              edge: 'width' as const,
              x: stage.x + stage.width,
              y: stage.y + stage.height / 2,
              tip: 'Drag to change the stage width',
            },
            {
              edge: 'depth' as const,
              x: stage.x + stage.width / 2,
              y: stage.y + stage.height,
              tip: 'Drag to change the stage depth',
            },
          ].map((h, i) => (
            <rect
              key={i}
              className={`stage-handle ${h.edge}${stageDrag === h.edge ? ' active' : ''}`}
              x={h.x - mark * 0.35}
              y={h.y - mark * 0.35}
              width={mark * 0.7}
              height={mark * 0.7}
              rx={mark * 0.1}
              onPointerDown={(e) => startStageDrag(e, h.edge)}
            >
              <title>{h.tip}</title>
            </rect>
          ))}
        </g>

        {listeners.map((l) => {
          const label = listenerLabel(listeners, l.id)
          const selected = l.id === selectedId
          const level = combinedLevelAt(l, sources)
          return (
            <g
              key={l.id}
              className={`listener${selected ? ' selected' : ''}`}
              transform={`translate(${l.x} ${l.y})`}
              tabIndex={0}
              role="button"
              aria-label={`${label} at ${l.x.toFixed(1)} m across, ${l.y.toFixed(1)} m down, hearing ${level === null ? 'nothing' : `${level.toFixed(0)} dB`}`}
              aria-pressed={selected}
              onPointerDown={(e) => startListenerDrag(e, l)}
              onFocus={() => dispatch({ type: 'select', id: l.id })}
              onKeyDown={(e) => onListenerKey(e, l)}
            >
              {selected && <circle className="halo" r={mark * PERSON_SCALE * 1.15} />}
              {/* A larger invisible area, so the person is easy to grab. */}
              <circle className="grab-area" r={mark * PERSON_SCALE} />
              <g className="body" transform={`scale(${mark * PERSON_SCALE})`}>
                <circle cx={0} cy={-0.78} r={0.2} />
                <path d={PERSON_PATH} />
              </g>
              <text
                className="listener-label"
                y={mark * PERSON_SCALE * 1.05 + font * 0.7}
                textAnchor="middle"
                fontSize={font * 0.7}
              >
                {label}
              </text>
              {level !== null && (
                <text
                  className="listener-level-text"
                  y={mark * PERSON_SCALE * 1.05 + font * 1.5}
                  textAnchor="middle"
                  fontSize={font * 0.8}
                  strokeWidth={font * 0.25}
                >
                  {level.toFixed(0)} dB
                </text>
              )}
            </g>
          )
        })}

        {speakers.map((s) => {
          const label = speakerLabel(speakers, s.id)
          const selected = s.id === selectedId
          const menuOpen = menuId === s.id && dragId === null && rotateId === null
          return (
            <g
              key={s.id}
              onPointerEnter={() => setMenuId(s.id)}
              onPointerLeave={() => setMenuId((id) => (id === s.id ? null : id))}
              onFocus={() => setMenuId(s.id)}
              onBlur={onGroupBlur}
            >
              <g
                className={`speaker ${s.role}${selected ? ' selected' : ''}`}
                transform={`translate(${s.x} ${s.y})`}
                tabIndex={0}
                role="button"
                aria-label={`${label} at ${s.x.toFixed(1)} m across, ${s.y.toFixed(1)} m down, facing ${s.angleDeg.toFixed(0)} degrees, ${s.view === 'path' ? 'showing sound path' : 'plain'}`}
                aria-pressed={selected}
                onPointerDown={(e) => startDrag(e, s)}
                onFocus={() => dispatch({ type: 'select', id: s.id })}
                onKeyDown={(e) => onSpeakerKey(e, s)}
              >
                <g transform={`rotate(${s.angleDeg})`}>
                  <line className="aim" x1={0} y1={0} x2={0} y2={mark * 2.2} />
                  <path
                    className="aim-head"
                    d={`M ${-mark * 0.4} ${mark * 1.7} L 0 ${mark * 2.4} L ${mark * 0.4} ${mark * 1.7} Z`}
                  />
                </g>
                {selected && (
                  <>
                    <circle className={`halo${rotateId === s.id ? ' turning' : ''}`} r={mark * 1.7} />
                    {/* A wide, invisible ring over the halo: press and drag it to turn the speaker. */}
                    <circle
                      className="rotate-grip"
                      r={mark * 1.7}
                      strokeWidth={mark * 0.6}
                      onPointerDown={(e) => startRotate(e, s)}
                    >
                      <title>Drag to turn the speaker (Shift snaps to {SNAP_DEG}°)</title>
                    </circle>
                  </>
                )}
                {s.mount === 'flown' && (
                  // A dashed frame marks a speaker hung from the roof.
                  <rect
                    className="flown-frame"
                    x={(-mark * SPEAKER_PIC_W) / 2 - mark * 0.15}
                    y={(-mark * SPEAKER_PIC_H) / 2 - mark * 0.15}
                    width={mark * (SPEAKER_PIC_W + 0.3)}
                    height={mark * (SPEAKER_PIC_H + 0.3)}
                  />
                )}
                <SpeakerDrawing
                  modelId={s.modelId}
                  x={(-mark * SPEAKER_PIC_W) / 2}
                  y={(-mark * SPEAKER_PIC_H) / 2}
                  width={mark * SPEAKER_PIC_W}
                  height={mark * SPEAKER_PIC_H}
                />
                {/* The role badge keeps the shapes from CLAUDE.md: a red square for a main, a dark diamond for a delay, a purple triangle for a foldback. */}
                <g transform={`translate(${(mark * SPEAKER_PIC_W) / 2} ${(mark * SPEAKER_PIC_H) / 2})`}>
                  {s.role === 'main' && (
                    <rect className="body" x={-mark * 0.3} y={-mark * 0.3} width={mark * 0.6} height={mark * 0.6} />
                  )}
                  {s.role === 'delay' && (
                    <path
                      className="body"
                      d={`M 0 ${-mark * 0.4} L ${mark * 0.4} 0 L 0 ${mark * 0.4} L ${-mark * 0.4} 0 Z`}
                    />
                  )}
                  {s.role === 'foldback' && (
                    <path
                      className="body"
                      d={`M 0 ${-mark * 0.38} L ${mark * 0.4} ${mark * 0.32} L ${-mark * 0.4} ${mark * 0.32} Z`}
                    />
                  )}
                </g>
                <text className="speaker-label" y={-mark * 1.8 - font * 0.7} textAnchor="middle" fontSize={font * 0.8}>
                  {label}
                </text>
                <text className="speaker-detail" y={-mark * 1.8} textAnchor="middle" fontSize={font * 0.6}>
                  {modelById.get(s.modelId)?.model ?? s.modelId}, {s.powerW.toFixed(0)} W
                  {s.mount === 'flown' ? ', flown' : ''}
                </text>
              </g>
              {menuOpen && renderMenu(s)}
            </g>
          )
        })}
      </svg>
      <p className="legend">
        <span className="key main" aria-hidden="true" /> Main speaker (red square badge)
        <span className="key delay" aria-hidden="true" /> Delay speaker (dark diamond badge)
        <span className="key foldback" aria-hidden="true" /> Foldback (purple triangle badge, stage only)
        <span className="key flown" aria-hidden="true" /> Flown (dashed frame)
        <PersonStanding className="key-icon" size={18} aria-hidden="true" /> Listener (person)
        <span className="key wave" aria-hidden="true" /> Sound waves (drawing only)
        <span className="key beam" aria-hidden="true" /> Sound path (each model's horizontal coverage)
        {seats.length + seatArcs.length > 0 && (
          <>
            <span className="key seats" aria-hidden="true" /> Seats (drawing only)
          </>
        )}
        <span className="grid-note">Grid: {gridStep} m</span>
      </p>
      {showSoundMap && (
        <p className="hint map-note">
          {sources.length === 0
            ? 'Add a main or delay speaker to see the dB lines.'
            : `dB lines: the combined level from every main and delay speaker, every 6 dB from 120 down to 78 dB, worked out on a ${soundMapCellM(W, L).toFixed(1)} m grid. They are shown only inside the sound paths; levels outside still count every speaker. Free field: no reflections, so real levels at the back will be a little higher.`}
        </p>
      )}
    </section>
  )
}
