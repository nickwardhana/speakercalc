import type { SVGProps } from 'react'
import { drawingKind, type DrawingKind } from '../speakers/drawing'

/**
 * A simple front view of a speaker cabinet, drawn in a 60 x 100 box.
 * Pass x, y, width and height to place it inside another SVG (such as the
 * room plan), or just width/height to use it on its own in the page.
 */

interface Props extends Pick<SVGProps<SVGSVGElement>, 'x' | 'y' | 'width' | 'height' | 'className'> {
  modelId: string
  /** Read out by screen readers; leave empty when a name is already shown next to it. */
  title?: string
}

/**
 * Colours are written on each shape (not only in CSS), so the drawing
 * still looks right when it is turned into a picture for the 3D view.
 */
const LOOK = {
  cab: { fill: '#2b2f36', stroke: '#111', strokeWidth: 1.5 },
  grille: { fill: '#3a3f46' },
  'horn-mouth': { fill: '#1a1c20', stroke: '#6b727c', strokeWidth: 1 },
  'horn-throat': { fill: '#0c0d0f' },
  'drv-surround': { fill: '#15171a', stroke: '#6b727c', strokeWidth: 1 },
  'drv-cone': { fill: '#23262b' },
  'drv-cap': { fill: '#4a5059' },
} as const

function Woofer({ cy, r }: { cy: number; r: number }) {
  return (
    <g>
      <circle className="drv-surround" {...LOOK['drv-surround']} cx={30} cy={cy} r={r} />
      <circle className="drv-cone" {...LOOK['drv-cone']} cx={30} cy={cy} r={r * 0.78} />
      <circle className="drv-cap" {...LOOK['drv-cap']} cx={30} cy={cy} r={r * 0.25} />
    </g>
  )
}

function Parts({ kind }: { kind: DrawingKind }) {
  switch (kind) {
    case 'horn-over-woofer-wide':
      // JBL SRX812: tall box, wide horn across the top, 12" woofer below.
      return (
        <>
          <rect className="cab" {...LOOK['cab']} x={4} y={2} width={52} height={96} rx={3} />
          <rect className="horn-mouth" {...LOOK['horn-mouth']} x={8} y={8} width={44} height={26} rx={2} />
          <path className="horn-throat" {...LOOK['horn-throat']} d="M14 12 L46 12 L34 21 L26 21 Z M26 25 L34 25 L46 30 L14 30 Z" />
          <rect className="horn-throat" {...LOOK['horn-throat']} x={27} y={20} width={6} height={6} />
          <Woofer cy={66} r={21} />
        </>
      )
    case 'coaxial':
      // Martin Audio CDD12: one 12" driver with the horn in its centre.
      return (
        <>
          <rect className="cab" {...LOOK['cab']} x={6} y={6} width={48} height={88} rx={3} />
          <rect className="grille" {...LOOK['grille']} x={10} y={10} width={40} height={80} rx={2} />
          <Woofer cy={50} r={20} />
          <circle className="horn-mouth" {...LOOK['horn-mouth']} cx={30} cy={50} r={9} />
          <circle className="horn-throat" {...LOOK['horn-throat']} cx={30} cy={50} r={3.5} />
        </>
      )
    case 'horn-over-woofer-square':
      // QSC AD-S12: square horn above a 12" woofer.
      return (
        <>
          <rect className="cab" {...LOOK['cab']} x={5} y={4} width={50} height={92} rx={3} />
          <rect className="horn-mouth" {...LOOK['horn-mouth']} x={15} y={10} width={30} height={30} rx={2} />
          <path className="horn-throat" {...LOOK['horn-throat']} d="M19 14 L41 14 L33 22 L27 22 Z M27 28 L33 28 L41 36 L19 36 Z" />
          <rect className="horn-throat" {...LOOK['horn-throat']} x={27} y={22} width={6} height={6} />
          <Woofer cy={68} r={20} />
        </>
      )
    case 'generic':
      // Any other model: a plain two-way box.
      return (
        <>
          <rect className="cab" {...LOOK['cab']} x={6} y={6} width={48} height={88} rx={3} />
          <rect className="horn-mouth" {...LOOK['horn-mouth']} x={20} y={13} width={20} height={14} rx={2} />
          <rect className="horn-throat" {...LOOK['horn-throat']} x={27} y={18} width={6} height={4} />
          <Woofer cy={62} r={18} />
        </>
      )
  }
}

export function SpeakerDrawing({ modelId, title, ...size }: Props) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 60 100"
      {...size}
      className={`speaker-drawing${size.className ? ` ${size.className}` : ''}`}
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      <Parts kind={drawingKind(modelId)} />
    </svg>
  )
}
