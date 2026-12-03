import { useEffect, useRef } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { contourLabels, contourSegments } from '../acoustics/contours'
import { combinedLevelAt, gridCentres, soundMapGrid } from '../acoustics/soundMap'
import type { RoomState } from '../room/room'
import { DEFAULT_COVERAGE_DEG, inBeam, listenerLabel, speakerLabel, stageRect } from '../room/room'
import {
  FOLDBACK_TILT_DEG,
  LISTENER_HEIGHT_M,
  SPEAKER_STAND_M,
  WALL_HEIGHT_M,
  beamDirection,
  speakerYawRad,
  surfaceHeightAt,
} from '../room/scene3d'
import { speakerSources } from '../room/sources'
import type { SpeakerModel } from '../speakers/library'
import { soundMapCellM } from './SoundMapLayer'
import { SpeakerDrawing } from './SpeakerDrawing'
import { KEY_LEVELS_DB } from './soundMapLevels'

interface Props {
  state: RoomState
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
}

function cssColour(name: string, fallback: string): THREE.Color {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  return new THREE.Color(value || fallback)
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
 * A 3D view of the room that you can spin and zoom. It is a drawing only:
 * every number on screen still comes from the 2D floor-plan distances.
 * Speakers and listeners are edited in the 2D plan.
 */
export default function Room3D({ state, models, showSoundMap }: Props) {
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
    stageRef.current = { renderer, camera, controls, content, scene }
    return () => {
      cancelAnimationFrame(frame)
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
    // Keep sound paths and waves inside the room: x 0..W, y 0..wall height, z 0..L.
    const clip = [
      new THREE.Plane(new THREE.Vector3(1, 0, 0), 0),
      new THREE.Plane(new THREE.Vector3(-1, 0, 0), W),
      new THREE.Plane(new THREE.Vector3(0, 1, 0), 0),
      new THREE.Plane(new THREE.Vector3(0, -1, 0), WALL_HEIGHT_M),
      new THREE.Plane(new THREE.Vector3(0, 0, 1), 0),
      new THREE.Plane(new THREE.Vector3(0, 0, -1), L),
    ]
    const reachM = Math.hypot(W, L, WALL_HEIGHT_M)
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
        const label = textSprite(`${l.level} dB`, 0.35, textColour, backColour)
        label.position.set(l.x, 0.3, l.y)
        add(label)
      }
    }

    // Walls: see-through, with solid edges.
    const walls = new THREE.BoxGeometry(W, WALL_HEIGHT_M, L)
    const wallMesh = new THREE.Mesh(
      walls,
      new THREE.MeshBasicMaterial({
        color: cssColour('--muted', '#5f6670'),
        transparent: true,
        opacity: 0.06,
        side: THREE.BackSide,
        depthWrite: false,
      }),
    )
    wallMesh.position.set(W / 2, WALL_HEIGHT_M / 2, L / 2)
    add(wallMesh)
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(walls),
      new THREE.LineBasicMaterial({ color: cssColour('--muted', '#5f6670') }),
    )
    edges.position.copy(wallMesh.position)
    add(edges)

    // Stage: 1 m high.
    const st = stageRect(room)
    const stageH = room.stage.heightM
    const stage = new THREE.Mesh(
      new THREE.BoxGeometry(st.width, stageH, st.height),
      new THREE.MeshStandardMaterial({ color: cssColour('--stage', '#dde1e6') }),
    )
    stage.position.set(st.x + st.width / 2, stageH / 2, st.y + st.height / 2)
    add(stage)
    const stageLabel = textSprite('Stage', 0.6, textColour, backColour)
    stageLabel.position.set(st.x + st.width / 2, stageH + 0.6, st.y + st.height / 2)
    add(stageLabel)

    // Speakers: a box on a stand, with the model's front picture.
    const cabinet = new THREE.Color('#2b2f36')
    for (const sp of state.speakers) {
      const ground = surfaceHeightAt(room, sp)
      const isFoldback = sp.role === 'foldback'
      // A foldback wedge sits on the stage floor, tilted up at the performers; others stand on a pole.
      const scale = isFoldback ? 0.7 : 1
      const centreY = isFoldback ? ground + (BOX.h * scale) / 2 : ground + SPEAKER_STAND_M
      const tiltDeg = isFoldback ? FOLDBACK_TILT_DEG : 0
      const group = new THREE.Group()
      group.position.set(sp.x, 0, sp.y)
      group.rotation.y = speakerYawRad(sp.angleDeg)

      if (!isFoldback) {
        const pole = new THREE.Mesh(
          new THREE.CylinderGeometry(0.035, 0.035, SPEAKER_STAND_M - BOX.h / 2),
          new THREE.MeshStandardMaterial({ color: 0x444444 }),
        )
        pole.position.y = ground + (SPEAKER_STAND_M - BOX.h / 2) / 2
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

      const label = textSprite(speakerLabel(state.speakers, sp.id), 0.45, textColour, backColour)
      label.position.set(sp.x, centreY + (BOX.h * scale) / 2 + 0.8, sp.y)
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
        const tri = (a: THREE.Vector3, b: THREE.Vector3) => points.push(origin.x, origin.y, origin.z, a.x, a.y, a.z, b.x, b.y, b.z)
        const at = (offset: number, elevation: number) => along(origin, beamDirection(sp.angleDeg, offset, elevation), reachM)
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

    // Listeners: a simple standing person with what they hear above their head.
    const personColour = cssColour('--accent', '#1565c0')
    for (const l of state.listeners) {
      const ground = surfaceHeightAt(room, l)
      const material = new THREE.MeshStandardMaterial({ color: personColour })
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 1.05, 4, 12), material)
      body.position.set(l.x, ground + 0.725, l.y)
      add(body)
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), material.clone())
      head.position.set(l.x, ground + LISTENER_HEIGHT_M - 0.05, l.y)
      add(head)
      const level = combinedLevelAt(l, sources)
      const text = `${listenerLabel(state.listeners, l.id)}${level === null ? '' : `: ${level.toFixed(0)} dB`}`
      const label = textSprite(text, 0.45, textColour, backColour)
      label.position.set(l.x, ground + LISTENER_HEIGHT_M + 0.55, l.y)
      add(label)
    }
  }, [state, models, showSoundMap, room, W, L])

  return (
    <section className="room-panel" aria-label="3D view of the room">
      <div ref={hostRef} className="room-3d" />
      <p className="hint">
        Drag to turn the view, scroll to zoom, right-drag to slide. Move and change speakers, listeners and the stage
        in the 2D plan. Each sound path is drawn as wide and as tall as the model's coverage, and waves ripple out
        every 5 seconds. This view is a drawing only: every level still uses the floor-plan distances, and heights are not
        counted.
      </p>
    </section>
  )
}
