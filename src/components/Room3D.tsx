import { useEffect, useRef, useState, type Dispatch } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js'
import { contourLabels, contourSegments } from '../acoustics/contours'
import { combinedLevelAt, gridCentres, soundMapGrid } from '../acoustics/soundMap'
import type { Action, RoomState } from '../room/room'
import { DEFAULT_COVERAGE_DEG, inBeam, listenerLabel, speakerLabel, stageRect } from '../room/room'
import {
  FOLDBACK_TILT_DEG,
  LISTENER_HEIGHT_M,
  OPEN_AIR_TOP_M,
  beamDirection,
  speakerYawRad,
  surfaceHeightAt,
} from '../room/scene3d'
import { speakerSources } from '../room/sources'
import { DEFAULT_SEATS, canStandOn, propLabel } from '../room/props'
import { arcPoint, getVenue, pitchRect, seatHeightAt, seatingArcs, seatingZones } from '../room/venues'
import type { SpeakerModel } from '../speakers/library'
import { soundMapCellM } from './SoundMapLayer'
import { SpeakerDrawing } from './SpeakerDrawing'
import { KEY_LEVELS_DB } from './soundMapLevels'
import { Move, RotateCw } from 'lucide-react'
import { NumberField } from './NumberField'

interface Props {
  state: RoomState
  dispatch: Dispatch<Action>
  models: SpeakerModel[]
  showSoundMap: boolean
}

/** Speaker box size in metres: width, height, depth. The front matches the drawing's 3 : 5 shape. */
const BOX = { w: 0.6, h: 1, d: 0.5 }

/** Sound waves leave each speaker every this many seconds, as in the plan. */
const WAVE_PERIOD_S = 5
/** A wave grows for this share of the period, then rests. */
const WAVE_ACTIVE = 0.8
/** Rings in each burst, and the gap between them in seconds. */
const WAVE_RINGS = 3
const WAVE_GAP_S = 0.3
/** Drawing limits so very wide speakers still make a sensible shape, in degrees. */
const MAX_DRAWN_COVERAGE_DEG = 170

/** The control on the selected item: arrows to move it, or a ring to spin it. Right-click switches. */
type GizmoMode = 'move' | 'spin'
/** Steps offered for spinning, in degrees. */
const SPIN_STEPS_DEG = [1, 5, 15, 45, 90]
/** A press that moves less than this many pixels counts as a click, not a drag. */
const CLICK_SLOP_PX = 5
/** Moves snap to this, in metres. */
const MOVE_SNAP_M = 0.1

interface Wave {
  mesh: THREE.Mesh
  material: THREE.MeshBasicMaterial
  delayS: number
  reachM: number
}

/** The point at `distance` along a speaker's sound path direction, offset from `origin`. */
function along(origin: THREE.Vector3, d: { x: number; y: number; z: number }, distance: number): THREE.Vector3 {
  return new THREE.Vector3(origin.x + d.x * distance, origin.y + d.y * distance, origin.z + d.z * distance)
}

interface Stage3D {
  renderer: THREE.WebGLRenderer
  camera: THREE.PerspectiveCamera
  controls: OrbitControls
  content: THREE.Group
  scene: THREE.Scene
  gizmo: TransformControls
  /** An invisible stand-in the gizmo moves; its position is copied into the room state. */
  proxy: THREE.Object3D
}

function cssColour(name: string, fallback: string): THREE.Color {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  return new THREE.Color(value || fallback)
}

/**
 * Lights washing up a wall: soft warm cones rising from the floor every 6 m or so,
 * fading out towards the top. Used as the wall's glow, so it shows on a dark wall.
 */
function wallWashTexture(lengthM: number, heightM: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = Math.max(64, Math.round((1024 * heightM) / lengthM))
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#000000'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  const count = Math.max(2, Math.round(lengthM / 6))
  const spacing = canvas.width / count
  ctx.globalCompositeOperation = 'lighter'
  for (let i = 0; i < count; i++) {
    const x = spacing * (i + 0.5)
    const bottom = canvas.height
    const reach = canvas.height * 0.95
    const glow = ctx.createRadialGradient(x, bottom, 0, x, bottom, reach)
    glow.addColorStop(0, 'rgba(255, 214, 160, 0.75)')
    glow.addColorStop(0.45, 'rgba(255, 190, 120, 0.3)')
    glow.addColorStop(1, 'rgba(255, 170, 90, 0)')
    ctx.save()
    // Squeeze the glow sideways so each light reads as a tall cone up the wall.
    ctx.translate(x, bottom)
    ctx.scale(Math.min(1, (spacing * 0.45) / reach), 1)
    ctx.translate(-x, -bottom)
    ctx.fillStyle = glow
    ctx.fillRect(x - reach, 0, reach * 2, bottom)
    ctx.restore()
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

/** Free every geometry, material and picture in a group, then empty it. */
function emptyGroup(group: THREE.Group, keep: Set<THREE.Texture>) {
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments || obj instanceof THREE.Sprite) {
      obj.geometry.dispose()
      const materials = Array.isArray(obj.material) ? obj.material : [obj.material]
      for (const m of materials) {
        const map = (m as THREE.MeshStandardMaterial).map
        if (map && !keep.has(map)) map.dispose()
        const glow = (m as THREE.MeshStandardMaterial).emissiveMap
        if (glow && !keep.has(glow)) glow.dispose()
        m.dispose()
      }
    }
  })
  group.clear()
}

/** A flat label that always faces the camera. */
function textSprite(text: string, heightM: number, textColour: string, backColour: string): THREE.Sprite {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D
  const fontPx = 48
  ctx.font = `600 ${fontPx}px system-ui, sans-serif`
  const width = Math.ceil(ctx.measureText(text).width) + 32
  canvas.width = width
  canvas.height = fontPx + 24
  ctx.font = `600 ${fontPx}px system-ui, sans-serif`
  ctx.fillStyle = backColour
  ctx.globalAlpha = 0.85
  ctx.beginPath()
  ctx.roundRect(0, 0, canvas.width, canvas.height, 14)
  ctx.fill()
  ctx.globalAlpha = 1
  ctx.fillStyle = textColour
  ctx.textBaseline = 'middle'
  ctx.fillText(text, 16, canvas.height / 2 + 2)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false }))
  sprite.scale.set((heightM * canvas.width) / canvas.height, heightM, 1)
  sprite.renderOrder = 10
  return sprite
}

/**
 * A 3D view of the room that you can spin and zoom. Click a speaker or
 * listener to select it, then drag its arrows to move it (across, along
 * and up/down) or right-click to switch to a ring that spins it, as in
 * Drumstructor. It is a drawing only: every number on screen still comes
 * from the 2D floor-plan distances, and height never changes a level.
 */
export default function Room3D({ state, dispatch, models, showSoundMap }: Props) {
  const [mode, setMode] = useState<GizmoMode>('move')
  const [spinStepDeg, setSpinStepDeg] = useState(5)
  /** The latest state and dispatch, for event handlers set up once. */
  const latest = useRef({ state, dispatch })
  useEffect(() => {
    latest.current = { state, dispatch }
  })
  /** True while the gizmo is being dragged, so the state does not move it back mid-drag. */
  const draggingRef = useRef(false)
  const hostRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<Stage3D | null>(null)
  /** The front picture of each model, made once and reused. */
  const frontsRef = useRef(new Map<string, THREE.Texture>())
  /** The moving sound waves, updated every frame. */
  const wavesRef = useRef<Wave[]>([])
  const { room } = state
  const W = room.widthM
  const L = room.lengthM

  // Set up the renderer, camera and controls once.
  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const renderer = new THREE.WebGLRenderer({ antialias: true })
    renderer.setPixelRatio(window.devicePixelRatio)
    renderer.outputColorSpace = THREE.SRGBColorSpace
    // Sound paths and waves are cut off at the walls, floor and ceiling.
    renderer.localClippingEnabled = true
    host.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    scene.background = cssColour('--bg', '#f4f5f7')
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8890a0, 2))
    const sun = new THREE.DirectionalLight(0xffffff, 1.5)
    sun.position.set(-20, 40, 30)
    scene.add(sun)
    const content = new THREE.Group()
    scene.add(content)

    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 2000)
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    // Stop the camera going under the floor.
    controls.maxPolarAngle = Math.PI / 2 - 0.05

    // The move/spin control (gizmo) on the selected item, working on an invisible stand-in.
    const proxy = new THREE.Object3D()
    // Turn about the up axis first, so a pure turn always reads back as a clean angle.
    proxy.rotation.order = 'YXZ'
    scene.add(proxy)
    const gizmo = new TransformControls(camera, renderer.domElement)
    gizmo.setSpace('local')
    gizmo.setTranslationSnap(MOVE_SNAP_M)
    scene.add(gizmo.getHelper())
    gizmo.addEventListener('dragging-changed', (e) => {
      draggingRef.current = Boolean(e.value)
      // While the gizmo is dragged, the camera stays still.
      controls.enabled = !e.value
    })
    gizmo.addEventListener('objectChange', () => {
      const { state: st, dispatch: send } = latest.current
      const id = st.selectedId
      const speaker = st.speakers.find((x) => x.id === id)
      const listener = st.listeners.find((x) => x.id === id)
      const prop = st.props.find((x) => x.id === id)
      if (!id || (!speaker && !listener && !prop)) return
      if (gizmo.mode === 'rotate') {
        if (speaker || prop) send({ type: 'setAngle', id, angleDeg: (-proxy.rotation.y * 180) / Math.PI })
        return
      }
      const x = Math.min(Math.max(proxy.position.x, 0), st.room.widthM)
      const y = Math.min(Math.max(proxy.position.z, 0), st.room.lengthM)
      send({ type: speaker ? 'moveSpeaker' : listener ? 'moveListener' : 'moveProp', id, x, y })
      // Height is measured from whatever is underneath: the stage or the floor.
      send({
        type: 'setHeight',
        id,
        heightM: proxy.position.y - surfaceHeightAt(st.room, { x, y }, prop && canStandOn(prop.kind) ? [] : st.props),
      })
    })

    // Clicks: a left click picks what is under the mouse; a right click switches move and spin.
    // A press that turns into a drag is left to the camera (left-drag orbits, right-drag slides).
    const raycaster = new THREE.Raycaster()
    let press: { x: number; y: number; button: number; onGizmo: boolean } | null = null
    const onDown = (e: PointerEvent) => {
      // The gizmo marks the handle under the mouse while hovering, so note it before the press is handled.
      press = { x: e.clientX, y: e.clientY, button: e.button, onGizmo: gizmo.axis !== null }
    }
    const onUp = (e: PointerEvent) => {
      const p = press
      press = null
      if (!p || p.button !== e.button) return
      if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > CLICK_SLOP_PX) return
      if (e.button === 2) {
        setMode((m) => (m === 'move' ? 'spin' : 'move'))
        return
      }
      if (e.button !== 0 || p.onGizmo) return
      const rect = renderer.domElement.getBoundingClientRect()
      const pointer = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1,
      )
      raycaster.setFromCamera(pointer, camera)
      let picked: string | null = null
      for (const hit of raycaster.intersectObjects(content.children, true)) {
        let obj: THREE.Object3D | null = hit.object
        while (obj && !obj.userData.pickId) obj = obj.parent
        if (obj) {
          picked = obj.userData.pickId as string
          break
        }
      }
      latest.current.dispatch({ type: 'select', id: picked })
    }
    const noMenu = (e: Event) => e.preventDefault()
    renderer.domElement.addEventListener('pointerdown', onDown)
    renderer.domElement.addEventListener('pointerup', onUp)
    renderer.domElement.addEventListener('contextmenu', noMenu)

    const resize = () => {
      const width = host.clientWidth
      const height = Math.max(320, Math.round(width * 0.65))
      renderer.setSize(width, height)
      camera.aspect = width / height
      camera.updateProjectionMatrix()
    }
    const observer = new ResizeObserver(resize)
    observer.observe(host)
    resize()

    let frame = 0
    const loop = () => {
      const t = performance.now() / 1000
      for (const w of wavesRef.current) {
        const phase = ((((t - w.delayS) % WAVE_PERIOD_S) + WAVE_PERIOD_S) % WAVE_PERIOD_S) / WAVE_PERIOD_S
        const growing = phase < WAVE_ACTIVE
        w.mesh.visible = growing
        if (growing) {
          const k = phase / WAVE_ACTIVE
          w.mesh.scale.setScalar(Math.max(0.01, w.reachM * k))
          w.material.opacity = 0.35 * (1 - k)
        }
      }
      controls.update()
      renderer.render(scene, camera)
      frame = requestAnimationFrame(loop)
    }
    loop()

    const fronts = frontsRef.current
    stageRef.current = { renderer, camera, controls, content, scene, gizmo, proxy }
    return () => {
      cancelAnimationFrame(frame)
      renderer.domElement.removeEventListener('pointerdown', onDown)
      renderer.domElement.removeEventListener('pointerup', onUp)
      renderer.domElement.removeEventListener('contextmenu', noMenu)
      gizmo.detach()
      gizmo.dispose()
      observer.disconnect()
      controls.dispose()
      emptyGroup(content, new Set())
      for (const t of fronts.values()) t.dispose()
      fronts.clear()
      renderer.dispose()
      host.removeChild(renderer.domElement)
      stageRef.current = null
    }
  }, [])

  // Put the camera at the back of the room, looking at the stage, whenever the room size changes.
  useEffect(() => {
    const s = stageRef.current
    if (!s) return
    const big = Math.max(W, L)
    s.camera.position.set(W / 2 + big * 0.35, big * 0.75, L + big * 0.55)
    s.controls.target.set(W / 2, 0, L / 2)
    s.controls.update()
  }, [W, L])

  // Rebuild the room's contents whenever anything in it changes.
  useEffect(() => {
    const s = stageRef.current
    if (!s) return
    const fronts = frontsRef.current
    emptyGroup(s.content, new Set(fronts.values()))
    wavesRef.current = []
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const venue = getVenue(room.venueId)
    // An open-air venue has no walls or roof, so sound paths are drawn up to a fixed height instead.
    const topM = venue.wallHeightM ?? OPEN_AIR_TOP_M
    // Labels grow in big venues so they can still be read from the default camera.
    const labelScale = Math.max(1, Math.max(W, L) / 30)
    // Keep sound paths and waves inside the room: x 0..W, y 0..wall height, z 0..L.
    const clip = [
      new THREE.Plane(new THREE.Vector3(1, 0, 0), 0),
      new THREE.Plane(new THREE.Vector3(-1, 0, 0), W),
      new THREE.Plane(new THREE.Vector3(0, 1, 0), 0),
      new THREE.Plane(new THREE.Vector3(0, -1, 0), topM),
      new THREE.Plane(new THREE.Vector3(0, 0, 1), 0),
      new THREE.Plane(new THREE.Vector3(0, 0, -1), L),
    ]
    const reachM = Math.hypot(W, L, topM)
    const roleColour = {
      main: cssColour('--main', '#d32f2f'),
      delay: cssColour('--delay', '#2b2f36'),
      foldback: cssColour('--foldback', '#7b1fa2'),
    }
    const waveColour = cssColour('--wave', '#000000')
    const add = (obj: THREE.Object3D) => s.content.add(obj)
    const big = Math.max(W, L)
    const textColour = `#${cssColour('--text', '#1c1f24').getHexString()}`
    const backColour = `#${cssColour('--panel', '#ffffff').getHexString()}`
    s.scene.background = cssColour('--bg', '#f4f5f7')

    // Floor.
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(W, L),
      new THREE.MeshStandardMaterial({ color: cssColour('--floor', '#ffffff') }),
    )
    floor.rotation.x = -Math.PI / 2
    floor.position.set(W / 2, 0, L / 2)
    add(floor)

    // Floor grid, every metre (every 5 m in a big room).
    const step = big <= 30 ? 1 : 5
    const gridPoints: number[] = []
    for (let x = step; x < W; x += step) gridPoints.push(x, 0.005, 0, x, 0.005, L)
    for (let z = step; z < L; z += step) gridPoints.push(0, 0.005, z, W, 0.005, z)
    const gridGeometry = new THREE.BufferGeometry()
    gridGeometry.setAttribute('position', new THREE.Float32BufferAttribute(gridPoints, 3))
    add(new THREE.LineSegments(gridGeometry, new THREE.LineBasicMaterial({ color: cssColour('--grid', '#e6e9ed') })))

    // The sound map's dB lines on the floor, only inside the speakers' sound paths, as in the plan.
    const sources = speakerSources(state.speakers, models).map((x) => x.source)
    if (showSoundMap && sources.length > 0) {
      const cellM = soundMapCellM(W, L)
      const grid = soundMapGrid(W, L, cellM, sources)
      const { xs, ys } = gridCentres(W, L, cellM)
      const coverage = new Map(models.map((m) => [m.id, m.coverageHorizontalDeg]))
      const inside = (p: { x: number; y: number }) =>
        state.speakers.some(
          (sp) =>
            sp.role !== 'foldback' && inBeam(sp, sp.angleDeg, coverage.get(sp.modelId) ?? DEFAULT_COVERAGE_DEG, p),
        )
      // The 6 dB lines on the floor, kept only inside the sound paths, as in the plan.
      const contours = KEY_LEVELS_DB.map((level) => ({
        level,
        segments: contourSegments(grid.levels, xs, ys, level).filter(([p, q]) =>
          inside({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }),
        ),
      }))
      const linePoints: number[] = []
      for (const c of contours) {
        for (const [p, q] of c.segments) linePoints.push(p.x, 0.02, p.y, q.x, 0.02, q.y)
      }
      const lineGeometry = new THREE.BufferGeometry()
      lineGeometry.setAttribute('position', new THREE.Float32BufferAttribute(linePoints, 3))
      add(new THREE.LineSegments(lineGeometry, new THREE.LineBasicMaterial({ color: cssColour('--text', '#1c1f24') })))
      for (const l of contourLabels(contours, Math.max(3, big / 6), W, L, 0.5, inside)) {
        const label = textSprite(`${l.level} dB`, 0.35 * labelScale, textColour, backColour)
        label.position.set(l.x, 0.3 * labelScale, l.y)
        add(label)
      }
    }

    // Walls: four solid panels in the venue's colour, each facing into the room, so the walls
    // between the camera and the room are hidden and the far ones show. No roof is drawn.
    // An open-air venue only gets its outline on the ground.
    if (venue.wallHeightM !== null) {
      const H = venue.wallHeightM
      const look = venue.walls ?? { colour: '#d9dce1', wallWash: false }
      const panels: { length: number; x: number; z: number; turn: number }[] = [
        { length: W, x: W / 2, z: 0, turn: 0 }, // top wall, behind the stage
        { length: W, x: W / 2, z: L, turn: Math.PI }, // back wall
        { length: L, x: 0, z: L / 2, turn: Math.PI / 2 }, // left wall
        { length: L, x: W, z: L / 2, turn: -Math.PI / 2 }, // right wall
      ]
      for (const panel of panels) {
        const wash = look.wallWash ? wallWashTexture(panel.length, H) : null
        const wall = new THREE.Mesh(
          new THREE.PlaneGeometry(panel.length, H),
          new THREE.MeshStandardMaterial({
            color: look.colour,
            roughness: 0.95,
            emissive: wash ? 0xffffff : 0x000000,
            emissiveMap: wash,
          }),
        )
        wall.position.set(panel.x, H / 2, panel.z)
        wall.rotation.y = panel.turn
        add(wall)
      }
      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(W, H, L)),
        new THREE.LineBasicMaterial({ color: cssColour('--muted', '#5f6670') }),
      )
      edges.position.set(W / 2, H / 2, L / 2)
      add(edges)
    } else {
      const outline = new THREE.BufferGeometry().setFromPoints(
        [
          [0, 0],
          [W, 0],
          [W, L],
          [0, L],
          [0, 0],
        ].map(([x, z]) => new THREE.Vector3(x, 0.02, z)),
      )
      add(new THREE.Line(outline, new THREE.LineBasicMaterial({ color: cssColour('--muted', '#5f6670') })))
    }

    // The soccer pitch: green grass with white markings.
    const pitch = pitchRect(room.venueId, W, L)
    if (pitch) {
      const grass = new THREE.Mesh(
        new THREE.PlaneGeometry(pitch.width, pitch.height),
        new THREE.MeshStandardMaterial({ color: 0x4f9a52 }),
      )
      grass.rotation.x = -Math.PI / 2
      grass.position.set(pitch.x + pitch.width / 2, 0.004, pitch.y + pitch.height / 2)
      add(grass)
      const y = 0.012
      const pts: number[] = []
      const line = (x1: number, z1: number, x2: number, z2: number) => pts.push(x1, y, z1, x2, y, z2)
      const box = (x: number, z: number, w: number, h: number) => {
        line(x, z, x + w, z)
        line(x + w, z, x + w, z + h)
        line(x + w, z + h, x, z + h)
        line(x, z + h, x, z)
      }
      box(pitch.x, pitch.y, pitch.width, pitch.height)
      line(pitch.x, pitch.y + pitch.height / 2, pitch.x + pitch.width, pitch.y + pitch.height / 2)
      const boxW = Math.min(40.3, (pitch.width * 2) / 3)
      const boxH = Math.min(16.5, pitch.height / 6)
      box(pitch.x + (pitch.width - boxW) / 2, pitch.y, boxW, boxH)
      box(pitch.x + (pitch.width - boxW) / 2, pitch.y + pitch.height - boxH, boxW, boxH)
      const r = Math.min(9.15, pitch.width / 4)
      const cx = pitch.x + pitch.width / 2
      const cz = pitch.y + pitch.height / 2
      for (let i = 0; i < 48; i++) {
        const a0 = (i / 48) * Math.PI * 2
        const a1 = ((i + 1) / 48) * Math.PI * 2
        line(cx + r * Math.cos(a0), cz + r * Math.sin(a0), cx + r * Math.cos(a1), cz + r * Math.sin(a1))
      }
      const markings = new THREE.BufferGeometry()
      markings.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
      add(new THREE.LineSegments(markings, new THREE.LineBasicMaterial({ color: 0xffffff })))
    }

    // Curved seats: each row is a ring piece raised to its height, stepping up outwards.
    const arcs = seatingArcs(room.venueId, W, L)
    arcs.forEach((arc) => {
      const rows = Math.max(1, Math.ceil((arc.outerR - arc.innerR) / arc.rowDepthM))
      for (let i = 0; i < rows; i++) {
        const r0 = arc.innerR + ((arc.outerR - arc.innerR) * i) / rows
        const r1 = arc.innerR + ((arc.outerR - arc.innerR) * (i + 1)) / rows
        const h = Math.max(0.05, seatHeightAt([], arcPoint(arc, (r0 + r1) / 2, (arc.fromDeg + arc.toDeg) / 2), [arc]))
        // The shape is drawn flat with y = −(room y), then stood up so its thickness becomes height.
        const shape = new THREE.Shape()
        const steps = 32
        for (let k = 0; k <= steps; k++) {
          const p = arcPoint(arc, r0, arc.fromDeg + ((arc.toDeg - arc.fromDeg) * k) / steps)
          if (k === 0) shape.moveTo(p.x, -p.y)
          else shape.lineTo(p.x, -p.y)
        }
        for (let k = steps; k >= 0; k--) {
          const p = arcPoint(arc, r1, arc.fromDeg + ((arc.toDeg - arc.fromDeg) * k) / steps)
          shape.lineTo(p.x, -p.y)
        }
        const tier = new THREE.Mesh(
          new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false }),
          new THREE.MeshStandardMaterial({ color: i % 2 ? '#a3a9b2' : '#8f96a0' }),
        )
        tier.rotation.x = -Math.PI / 2
        add(tier)
      }
    })

    // Seats: stepped tiers, one block per row, rising towards each block's high side.
    const stRect = stageRect(room)
    const seatColours = [new THREE.Color('#8f96a0'), new THREE.Color('#a3a9b2')]
    for (const z of seatingZones(room.venueId, W, L, stRect.y + stRect.height)) {
      const across = z.highSide === 'top' || z.highSide === 'bottom'
      const depth = across ? z.height : z.width
      const rows = Math.max(1, Math.ceil(depth / z.rowDepthM))
      for (let i = 0; i < rows; i++) {
        const from = (i * depth) / rows
        const to = ((i + 1) * depth) / rows
        // Row i counted from the low side; place it in room coordinates.
        const lo = { bottom: z.y + from, top: z.y + z.height - to, right: z.x + from, left: z.x + z.width - to }[
          z.highSide
        ]
        const rect = across ? { x: z.x, y: lo, w: z.width, d: to - from } : { x: lo, y: z.y, w: to - from, d: z.height }
        const h = Math.max(0.05, seatHeightAt([z], { x: rect.x + rect.w / 2, y: rect.y + rect.d / 2 }))
        const tier = new THREE.Mesh(
          new THREE.BoxGeometry(rect.w, h, rect.d),
          new THREE.MeshStandardMaterial({ color: seatColours[i % 2] }),
        )
        tier.position.set(rect.x + rect.w / 2, h / 2, rect.y + rect.d / 2)
        add(tier)
      }
    }

    // Stage: 1 m high.
    const st = stageRect(room)
    const stageH = room.stage.heightM
    const stage = new THREE.Mesh(
      new THREE.BoxGeometry(st.width, stageH, st.height),
      new THREE.MeshStandardMaterial({ color: cssColour('--stage', '#dde1e6') }),
    )
    stage.position.set(st.x + st.width / 2, stageH / 2, st.y + st.height / 2)
    add(stage)
    const stageLabel = textSprite('Stage', 0.6 * labelScale, textColour, backColour)
    stageLabel.position.set(st.x + st.width / 2, stageH + 0.6 * labelScale, st.y + st.height / 2)
    add(stageLabel)

    // Speakers: a box on a stand, with the model's front picture.
    const cabinet = new THREE.Color('#2b2f36')
    for (const sp of state.speakers) {
      const ground = surfaceHeightAt(room, sp, state.props)
      const isFoldback = sp.role === 'foldback'
      // A foldback wedge is smaller and tilted up at the performers; every box stands on a pole if it is raised.
      const scale = isFoldback ? 0.7 : 1
      const centreY = ground + sp.heightM
      const tiltDeg = isFoldback ? FOLDBACK_TILT_DEG : 0
      const group = new THREE.Group()
      group.position.set(sp.x, 0, sp.y)
      group.rotation.y = speakerYawRad(sp.angleDeg)
      group.userData.pickId = sp.id

      if (sp.mount === 'flown') {
        // Hung from the roof on two rigging lines; in the open air, from a short truss above it.
        const top = centreY + (BOX.h * scale) / 2
        const anchorY = venue.wallHeightM ?? top + 3
        const rigPoints: number[] = []
        for (const side of [-1, 1]) {
          const x = side * BOX.w * scale * 0.35
          rigPoints.push(x, top, 0, x, anchorY, 0)
        }
        const rigGeometry = new THREE.BufferGeometry()
        rigGeometry.setAttribute('position', new THREE.Float32BufferAttribute(rigPoints, 3))
        group.add(new THREE.LineSegments(rigGeometry, new THREE.LineBasicMaterial({ color: 0x333333 })))
        const truss = new THREE.Mesh(
          new THREE.BoxGeometry(BOX.w * scale * 1.4, 0.15, 0.15),
          new THREE.MeshStandardMaterial({ color: 0x777777 }),
        )
        truss.position.y = anchorY
        group.add(truss)
      }
      const poleLength = sp.heightM - (BOX.h * scale) / 2
      if (sp.mount !== 'flown' && poleLength > 0.05) {
        const pole = new THREE.Mesh(
          new THREE.CylinderGeometry(0.035, 0.035, poleLength),
          new THREE.MeshStandardMaterial({ color: 0x444444 }),
        )
        pole.position.y = ground + poleLength / 2
        group.add(pole)
      }

      let front = fronts.get(sp.modelId)
      if (!front) {
        const svg = renderToStaticMarkup(<SpeakerDrawing modelId={sp.modelId} width={240} height={400} />)
        front = new THREE.TextureLoader().load(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`)
        front.colorSpace = THREE.SRGBColorSpace
        fronts.set(sp.modelId, front)
      }
      const side = () => new THREE.MeshStandardMaterial({ color: cabinet })
      // Box faces in three.js order: +x, −x, +y, −y, +z (front), −z.
      const box = new THREE.Mesh(new THREE.BoxGeometry(BOX.w * scale, BOX.h * scale, BOX.d * scale), [
        side(),
        side(),
        side(),
        side(),
        new THREE.MeshStandardMaterial({ map: front }),
        side(),
      ])
      box.position.y = centreY
      box.rotation.x = (-tiltDeg * Math.PI) / 180
      group.add(box)

      // Role badge on top: a red cube for a main, a dark diamond for a delay, a purple cone for a foldback.
      const badgeMaterial = new THREE.MeshStandardMaterial({ color: roleColour[sp.role] })
      const badge =
        sp.role === 'main'
          ? new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.22), badgeMaterial)
          : sp.role === 'delay'
            ? new THREE.Mesh(new THREE.OctahedronGeometry(0.16), badgeMaterial)
            : new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.26, 3), badgeMaterial)
      badge.position.y = centreY + (BOX.h * scale) / 2 + 0.25
      group.add(badge)
      add(group)

      const label = textSprite(speakerLabel(state.speakers, sp.id), 0.45 * labelScale, textColour, backColour)
      label.position.set(sp.x, centreY + (BOX.h * scale) / 2 + 0.8 * labelScale, sp.y)
      add(label)

      // The sound path in 3D: a see-through wedge as wide as the model's horizontal and vertical coverage.
      const model = models.find((m) => m.id === sp.modelId)
      const hDeg = Math.min(model?.coverageHorizontalDeg ?? DEFAULT_COVERAGE_DEG, MAX_DRAWN_COVERAGE_DEG)
      const vDeg = Math.min(model?.coverageVerticalDeg ?? DEFAULT_COVERAGE_DEG, MAX_DRAWN_COVERAGE_DEG)
      const origin = new THREE.Vector3(sp.x, centreY, sp.y)
      const eLow = Math.max(tiltDeg - vDeg / 2, -89)
      const eHigh = Math.min(tiltDeg + vDeg / 2, 89)
      if (sp.view === 'path') {
        const steps = 16
        const points: number[] = []
        const tri = (a: THREE.Vector3, b: THREE.Vector3) =>
          points.push(origin.x, origin.y, origin.z, a.x, a.y, a.z, b.x, b.y, b.z)
        const at = (offset: number, elevation: number) =>
          along(origin, beamDirection(sp.angleDeg, offset, elevation), reachM)
        for (let i = 0; i < steps; i++) {
          const a0 = -hDeg / 2 + (hDeg * i) / steps
          const a1 = -hDeg / 2 + (hDeg * (i + 1)) / steps
          tri(at(a0, eHigh), at(a1, eHigh)) // top
          tri(at(a0, eLow), at(a1, eLow)) // bottom
          const e0 = eLow + ((eHigh - eLow) * i) / steps
          const e1 = eLow + ((eHigh - eLow) * (i + 1)) / steps
          tri(at(-hDeg / 2, e0), at(-hDeg / 2, e1)) // one side
          tri(at(hDeg / 2, e0), at(hDeg / 2, e1)) // the other side
        }
        const wedgeGeometry = new THREE.BufferGeometry()
        wedgeGeometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
        add(
          new THREE.Mesh(
            wedgeGeometry,
            new THREE.MeshBasicMaterial({
              color: roleColour[sp.role],
              transparent: true,
              opacity: sp.id === state.selectedId ? 0.12 : 0.06,
              side: THREE.DoubleSide,
              depthWrite: false,
              clippingPlanes: clip,
            }),
          ),
        )
        // Dotted edges from the speaker out along the four corners of the sound path.
        const edgePoints: number[] = []
        for (const [offset, elevation] of [
          [-hDeg / 2, eLow],
          [hDeg / 2, eLow],
          [-hDeg / 2, eHigh],
          [hDeg / 2, eHigh],
        ]) {
          const end = at(offset, elevation)
          edgePoints.push(origin.x, origin.y, origin.z, end.x, end.y, end.z)
        }
        const edgeGeometry = new THREE.BufferGeometry()
        edgeGeometry.setAttribute('position', new THREE.Float32BufferAttribute(edgePoints, 3))
        const edgeLines = new THREE.LineSegments(
          edgeGeometry,
          new THREE.LineDashedMaterial({
            color: roleColour[sp.role],
            dashSize: 0.25,
            gapSize: 0.35,
            clippingPlanes: clip,
          }),
        )
        edgeLines.computeLineDistances()
        add(edgeLines)
      }

      // Sound waves in 3D: curved shells that grow out through the sound path and fade.
      if (!reducedMotion) {
        const h = (hDeg * Math.PI) / 180
        for (let i = 0; i < WAVE_RINGS; i++) {
          const material = new THREE.MeshBasicMaterial({
            color: waveColour,
            transparent: true,
            opacity: 0,
            side: THREE.DoubleSide,
            depthWrite: false,
            clippingPlanes: clip,
          })
          // A piece of a sphere facing +z, as wide as the coverage (see SphereGeometry's angle layout).
          const shell = new THREE.Mesh(
            new THREE.SphereGeometry(
              1,
              32,
              16,
              Math.PI / 2 - h / 2,
              h,
              Math.PI / 2 - (eHigh * Math.PI) / 180,
              ((eHigh - eLow) * Math.PI) / 180,
            ),
            material,
          )
          shell.position.copy(origin)
          shell.rotation.y = speakerYawRad(sp.angleDeg)
          shell.visible = false
          add(shell)
          wavesRef.current.push({ mesh: shell, material, delayS: i * WAVE_GAP_S, reachM })
        }
      }
    }

    // Objects: instruments, curtains, screens and FOH gear. Drawing only.
    const mat = (color: THREE.ColorRepresentation, extra: THREE.MeshStandardMaterialParameters = {}) =>
      new THREE.MeshStandardMaterial({ color, ...extra })
    for (const p of state.props) {
      const base = surfaceHeightAt(room, p, canStandOn(p.kind) ? [] : state.props) + p.heightM
      const g = new THREE.Group()
      g.position.set(p.x, base, p.y)
      g.rotation.y = speakerYawRad(p.angleDeg)
      g.userData.pickId = p.id
      const put = (mesh: THREE.Object3D, x: number, y: number, z: number) => {
        mesh.position.set(x, y, z)
        g.add(mesh)
        return mesh
      }
      const { widthM: w, depthM: d, tallM: t } = p
      switch (p.kind) {
        case 'drums': {
          const shell = mat('#7a1f2b')
          const metal = mat('#b8892e', { metalness: 0.6, roughness: 0.35 })
          const stand = mat('#555555')
          const kickR = Math.min(0.3, t * 0.25)
          const kick = put(
            new THREE.Mesh(new THREE.CylinderGeometry(kickR, kickR, 0.45, 24), shell),
            0,
            kickR,
            d * 0.15,
          )
          kick.rotation.x = Math.PI / 2
          put(new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.22, 20), shell), -0.2, kickR * 2 + 0.12, d * 0.05)
          put(new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.22, 20), shell), 0.2, kickR * 2 + 0.12, d * 0.05)
          put(new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.5, 20), shell), w * 0.3, 0.25, d * 0.15)
          put(new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.15, 20), shell), -w * 0.25, 0.6, d * 0.18)
          for (const [cx, cz, r, h] of [
            [-w * 0.36, -d * 0.28, 0.3, t],
            [w * 0.36, -d * 0.3, 0.32, t * 1.05],
          ]) {
            put(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, h), stand), cx, h / 2, cz)
            put(new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.95, 0.01, 28), metal), cx, h, cz)
          }
          break
        }
        case 'keyboard': {
          put(new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, d), mat('#202225')), 0, t - 0.06, 0)
          put(new THREE.Mesh(new THREE.BoxGeometry(w * 0.9, 0.02, d * 0.4), mat('#f2f2f2')), 0, t + 0.01, d * 0.2)
          for (const side of [-1, 1]) {
            put(
              new THREE.Mesh(new THREE.BoxGeometry(0.04, t - 0.12, d * 0.8), mat('#444444')),
              side * w * 0.4,
              (t - 0.12) / 2,
              0,
            )
          }
          break
        }
        case 'guitar-amp':
        case 'bass-amp': {
          put(new THREE.Mesh(new THREE.BoxGeometry(w, t, d), mat('#1d1d1f')), 0, t / 2, 0)
          put(new THREE.Mesh(new THREE.PlaneGeometry(w * 0.85, t * 0.7), mat('#55524c')), 0, t * 0.42, d / 2 + 0.002)
          break
        }
        case 'mic-stand': {
          const m = mat('#333333')
          put(new THREE.Mesh(new THREE.CylinderGeometry(w * 0.4, w * 0.4, 0.03, 20), m), 0, 0.015, 0)
          put(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, t), m), 0, t / 2, 0)
          put(new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 8), mat('#888888')), 0, t + 0.04, 0.08)
          break
        }
        case 'curtain': {
          // A draped panel: a plane with gentle folds, hanging from its top edge.
          const folds = Math.max(4, Math.round(w / 0.6))
          const geometry = new THREE.PlaneGeometry(w, t, folds * 6, 1)
          const pos = geometry.attributes.position
          for (let i = 0; i < pos.count; i++) {
            pos.setZ(i, Math.sin((pos.getX(i) / w) * folds * Math.PI) * d * 0.5)
          }
          geometry.computeVertexNormals()
          put(new THREE.Mesh(geometry, mat('#5c1520', { side: THREE.DoubleSide, roughness: 0.9 })), 0, t / 2, 0)
          break
        }
        case 'screen': {
          put(new THREE.Mesh(new THREE.BoxGeometry(w, t, d), mat('#111214')), 0, t / 2, 0)
          put(
            new THREE.Mesh(new THREE.PlaneGeometry(w * 0.96, t * 0.94), mat('#2a3340', { emissive: '#1b2530' })),
            0,
            t / 2,
            d / 2 + 0.003,
          )
          // On legs down to the floor or stage when it is lifted.
          if (p.heightM > 0.05) {
            for (const side of [-1, 1]) {
              put(
                new THREE.Mesh(new THREE.BoxGeometry(0.08, p.heightM, 0.08), mat('#555555')),
                side * w * 0.4,
                -p.heightM / 2,
                0,
              )
            }
          }
          break
        }
        case 'seat-rows': {
          // Stepped tiers when the rows rise, and a simple chair (pedestal, seat, back) for every seat.
          const s = p.seats ?? DEFAULT_SEATS
          const sp = s.rowSpacingM
          const seatCountTotal = s.rows * s.perRow
          const pedestal = new THREE.InstancedMesh(
            new THREE.BoxGeometry(0.08, 0.4, 0.08),
            mat('#3a3a3a'),
            seatCountTotal,
          )
          const seat = new THREE.InstancedMesh(
            new THREE.BoxGeometry(s.seatWidthM * 0.85, 0.08, sp * 0.45),
            mat('#8c1d2c', { roughness: 0.9 }),
            seatCountTotal,
          )
          const back = new THREE.InstancedMesh(
            new THREE.BoxGeometry(s.seatWidthM * 0.85, 0.45, 0.06),
            mat('#7a1826', { roughness: 0.9 }),
            seatCountTotal,
          )
          const m4 = new THREE.Matrix4()
          let n = 0
          for (let r = 0; r < s.rows; r++) {
            const rowZ = d / 2 - (r + 0.5) * sp
            const rowY = r * s.riseM
            if (rowY > 0.001) {
              put(new THREE.Mesh(new THREE.BoxGeometry(w, rowY, sp), mat('#4b4f57')), 0, rowY / 2, rowZ)
            }
            for (let i = 0; i < s.perRow; i++) {
              const x = -w / 2 + (i + 0.5) * s.seatWidthM
              pedestal.setMatrixAt(n, m4.makeTranslation(x, rowY + 0.2, rowZ + sp * 0.05))
              seat.setMatrixAt(n, m4.makeTranslation(x, rowY + 0.44, rowZ + sp * 0.05))
              back.setMatrixAt(n, m4.makeTranslation(x, rowY + 0.7, rowZ - sp * 0.2))
              n++
            }
          }
          g.add(pedestal, seat, back)
          break
        }
        case 'riser': {
          // A deck on legs with a dark skirt round the sides, like a staging platform.
          put(new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, d), mat('#5a4632', { roughness: 0.8 })), 0, t - 0.025, 0)
          put(
            new THREE.Mesh(new THREE.BoxGeometry(w * 0.995, t - 0.05, d * 0.995), mat('#1c1c1e', { roughness: 1 })),
            0,
            (t - 0.05) / 2,
            0,
          )
          break
        }
        case 'foh-box': {
          put(new THREE.Mesh(new THREE.BoxGeometry(w, t, d), mat('#6b7079')), 0, t / 2, 0)
          const rail = new THREE.LineSegments(
            new THREE.EdgesGeometry(new THREE.BoxGeometry(w, 1, d)),
            new THREE.LineBasicMaterial({ color: 0x333333 }),
          )
          put(rail, 0, t + 0.5, 0)
          break
        }
        case 'foh-desk': {
          const top = put(new THREE.Mesh(new THREE.BoxGeometry(w, 0.15, d), mat('#26292e')), 0, t - 0.075, 0)
          top.rotation.x = 0.15
          put(new THREE.Mesh(new THREE.PlaneGeometry(w * 0.9, d * 0.7), mat('#3d4450')), 0, t + 0.004, 0).rotation.x =
            -Math.PI / 2 + 0.15
          for (const side of [-1, 1]) {
            put(
              new THREE.Mesh(new THREE.BoxGeometry(0.06, t - 0.15, d * 0.8), mat('#444444')),
              side * w * 0.42,
              (t - 0.15) / 2,
              0,
            )
          }
          const db = combinedLevelAt(p, sources)
          const label = textSprite(
            `FOH${db === null ? '' : `: ${db.toFixed(0)} dB`}`,
            0.45 * labelScale,
            textColour,
            backColour,
          )
          label.position.set(p.x, base + t + 0.6 * labelScale, p.y)
          add(label)
          break
        }
      }
      add(g)
    }

    // Listeners: a simple standing person with what they hear above their head.
    const personColour = cssColour('--accent', '#1565c0')
    for (const l of state.listeners) {
      const ground = surfaceHeightAt(room, l, state.props) + l.heightM
      const person = new THREE.Group()
      person.userData.pickId = l.id
      const material = new THREE.MeshStandardMaterial({ color: personColour })
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 1.05, 4, 12), material)
      body.position.set(l.x, ground + 0.725, l.y)
      person.add(body)
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), material.clone())
      head.position.set(l.x, ground + LISTENER_HEIGHT_M - 0.05, l.y)
      person.add(head)
      add(person)
      const level = combinedLevelAt(l, sources)
      const text = `${listenerLabel(state.listeners, l.id)}${level === null ? '' : `: ${level.toFixed(0)} dB`}`
      const label = textSprite(text, 0.45 * labelScale, textColour, backColour)
      label.position.set(l.x, ground + LISTENER_HEIGHT_M + 0.55 * labelScale, l.y)
      add(label)
    }
  }, [state, models, showSoundMap, room, W, L])

  const selectedSpeaker = state.speakers.find((x) => x.id === state.selectedId)
  const selectedListener = state.listeners.find((x) => x.id === state.selectedId)
  const selectedProp = state.props.find((x) => x.id === state.selectedId)
  const selected = selectedSpeaker ?? selectedListener ?? selectedProp
  // People only move; they have no direction to spin.
  const effectiveMode: GizmoMode = selectedListener ? 'move' : mode

  // Put the gizmo on the selected item, in the chosen mode, unless it is being dragged right now.
  useEffect(() => {
    const s = stageRef.current
    if (!s) return
    const { gizmo, proxy } = s
    gizmo.setRotationSnap((spinStepDeg * Math.PI) / 180)
    if (!selected) {
      gizmo.detach()
      return
    }
    if (draggingRef.current) return
    const under = selectedProp && canStandOn(selectedProp.kind) ? [] : state.props
    proxy.position.set(selected.x, surfaceHeightAt(room, selected, under) + selected.heightM, selected.y)
    const turned = selectedSpeaker ?? selectedProp
    proxy.rotation.set(0, turned ? speakerYawRad(turned.angleDeg) : 0, 0)
    gizmo.attach(proxy)
    const spin = effectiveMode === 'spin'
    gizmo.setMode(spin ? 'rotate' : 'translate')
    // Spinning turns only about the up axis; moving uses all three arrows.
    gizmo.showX = !spin
    gizmo.showZ = !spin
    gizmo.showY = true
  }, [selected, selectedSpeaker, selectedProp, effectiveMode, spinStepDeg, room, state.props])

  const selectedName = selectedSpeaker
    ? speakerLabel(state.speakers, selectedSpeaker.id)
    : selectedListener
      ? listenerLabel(state.listeners, selectedListener.id)
      : selectedProp
        ? propLabel(state.props, selectedProp.id)
        : null

  return (
    <section className="room-panel" aria-label="3D view of the room">
      <div className="gizmo-bar">
        {selected && selectedName ? (
          <>
            <strong>{selectedName}</strong>
            <div className="view-switch" role="group" aria-label="Control">
              <button
                type="button"
                className={effectiveMode === 'move' ? 'toggle on' : 'toggle'}
                aria-pressed={effectiveMode === 'move'}
                onClick={() => setMode('move')}
              >
                <Move size={16} aria-hidden="true" /> Move
              </button>
              <button
                type="button"
                className={effectiveMode === 'spin' ? 'toggle on' : 'toggle'}
                aria-pressed={effectiveMode === 'spin'}
                disabled={!selectedSpeaker && !selectedProp}
                onClick={() => setMode('spin')}
              >
                <RotateCw size={16} aria-hidden="true" /> Spin
              </button>
            </div>
            <label className="field inline">
              <span>Spin step</span>
              <select value={spinStepDeg} onChange={(e) => setSpinStepDeg(Number(e.target.value))}>
                {SPIN_STEPS_DEG.map((d) => (
                  <option key={d} value={d}>
                    {d}°
                  </option>
                ))}
              </select>
            </label>
            <NumberField
              label="Height"
              unit="m"
              value={selected.heightM}
              decimals={1}
              step={0.1}
              onCommit={(heightM) => dispatch({ type: 'setHeight', id: selected.id, heightM })}
            />
          </>
        ) : (
          <span className="hint">Click a speaker or person to select it.</span>
        )}
      </div>
      <div ref={hostRef} className="room-3d" />
      <p className="hint">
        Click a speaker or person to select it. In Move, drag the red and blue arrows to slide it across the room
        (forward, back, left, right; the arrows follow the way a speaker faces) and the green arrow to lift it up or
        down. Right-click to switch to Spin, then drag the ring to turn the speaker in steps of the chosen size;
        right-click again to go back to Move. Delete removes it. Left-drag on empty space turns the view, right-drag
        slides it, and scroll zooms. Drawing only: height never changes a level, which still uses the floor-plan
        distances.
      </p>
    </section>
  )
}
