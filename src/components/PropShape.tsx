import { DEFAULT_SEATS, type Prop } from '../room/props'

/**
 * A top-down outline of an object, centred on (0, 0) with its front facing
 * down (+y), in metres. Drawn inside the room SVG. Drawing only.
 */
export function PropShape({ prop }: { prop: Prop }) {
  const w = prop.widthM
  const d = prop.depthM
  const x0 = -w / 2
  const y0 = -d / 2
  const base = <rect className="prop-body" x={x0} y={y0} width={w} height={d} rx={Math.min(w, d) * 0.08} />
  switch (prop.kind) {
    case 'drums': {
      const k = Math.min(w, d) / 2
      return (
        <>
          <rect className="prop-body faint" x={x0} y={y0} width={w} height={d} rx={k * 0.2} />
          {/* Cymbals behind, toms in the middle, kick and snare at the front. */}
          <circle className="prop-detail dashed" cx={-w * 0.36} cy={-d * 0.28} r={k * 0.3} />
          <circle className="prop-detail dashed" cx={w * 0.36} cy={-d * 0.3} r={k * 0.32} />
          <circle className="prop-detail" cx={-w * 0.12} cy={-d * 0.12} r={k * 0.16} />
          <circle className="prop-detail" cx={w * 0.12} cy={-d * 0.12} r={k * 0.16} />
          <circle className="prop-detail" cx={w * 0.3} cy={d * 0.15} r={k * 0.22} />
          <circle className="prop-detail" cx={-w * 0.25} cy={d * 0.18} r={k * 0.17} />
          <ellipse className="prop-detail strong" cx={0} cy={d * 0.15} rx={k * 0.3} ry={k * 0.22} />
        </>
      )
    }
    case 'keyboard':
      return (
        <>
          {base}
          {Array.from({ length: 13 }, (_, i) => (
            <line
              key={i}
              className="prop-detail"
              x1={x0 + (w * (i + 1)) / 14}
              y1={d * 0.05}
              x2={x0 + (w * (i + 1)) / 14}
              y2={d / 2}
            />
          ))}
        </>
      )
    case 'guitar-amp':
    case 'bass-amp':
      return (
        <>
          {base}
          {/* Grille lines along the front. */}
          {[0.2, 0.32, 0.44].map((f) => (
            <line key={f} className="prop-detail" x1={x0 + w * 0.1} y1={d * f} x2={x0 + w * 0.9} y2={d * f} />
          ))}
        </>
      )
    case 'mic-stand':
      return (
        <>
          <circle className="prop-body" r={Math.min(w, d) * 0.3} />
          <line className="prop-detail strong" x1={0} y1={0} x2={0} y2={d * 0.5} />
        </>
      )
    case 'curtain': {
      // A wavy line across the width, like the folds of a drape seen from above.
      const folds = Math.max(4, Math.round(w / 0.6))
      let path = `M ${x0} 0`
      for (let i = 0; i < folds; i++) {
        const xa = x0 + (w * (i + 0.5)) / folds
        const xb = x0 + (w * (i + 1)) / folds
        path += ` Q ${xa} ${i % 2 ? d : -d} ${xb} 0`
      }
      return <path className="prop-curtain" d={path} />
    }
    case 'screen':
      return (
        <>
          <rect className="prop-body dark" x={x0} y={y0} width={w} height={d} />
          <line className="prop-detail light" x1={x0} y1={d / 2} x2={-x0} y2={d / 2} />
        </>
      )
    case 'seat-rows': {
      // Each row as a line along the seat fronts with a tick between seats. The front row is nearest the stage.
      const s = prop.seats ?? DEFAULT_SEATS
      let path = ''
      for (let r = 0; r < s.rows; r++) {
        const front = d / 2 - r * s.rowSpacingM - s.rowSpacingM * 0.15
        const back = front - s.rowSpacingM * 0.55
        path += `M${x0} ${front}H${-x0}`
        for (let i = 0; i <= s.perRow; i++) {
          const x = x0 + i * s.seatWidthM
          path += `M${x} ${front}V${back}`
        }
      }
      return (
        <>
          <rect className="prop-body faint" x={x0} y={y0} width={w} height={d} />
          <path className="prop-detail" d={path} />
        </>
      )
    }
    case 'riser':
      // A staging deck, drawn as a box with a cross, the usual plan mark for a platform.
      return (
        <>
          <rect className="prop-body" x={x0} y={y0} width={w} height={d} />
          <line className="prop-detail" x1={x0} y1={y0} x2={-x0} y2={-y0} />
          <line className="prop-detail" x1={-x0} y1={y0} x2={x0} y2={-y0} />
        </>
      )
    case 'foh-box':
      return <rect className="prop-body dashed" x={x0} y={y0} width={w} height={d} />
    case 'foh-desk':
      return (
        <>
          {base}
          {Array.from({ length: 8 }, (_, i) => (
            <line
              key={i}
              className="prop-detail"
              x1={x0 + (w * (i + 1)) / 9}
              y1={y0 + d * 0.2}
              x2={x0 + (w * (i + 1)) / 9}
              y2={y0 + d * 0.8}
            />
          ))}
        </>
      )
  }
}
