/** The drag hint beside a hovered tile's "+": an arrow travelling out along a straight or S-bent
 *  path, on a loop (resting at its end under reduced motion). */
import type { CSSProperties, ReactNode } from 'react'
import type { Bend } from './tileHover'

// The drag hint beside the hovered tile's "+": just past the handle, its path starting level with
// it (see HINT_PATHS).
const dragHint: CSSProperties = {
  position: 'absolute',
  left: '100%',
  top: '50%',
  marginLeft: 14,
  overflow: 'visible',
  pointerEvents: 'none'
}
/** The hovered tile's drag hint beside its "+": an arrow travelling along a path bent `bend`. */
export function DragHint({ bend }: { bend: Bend }): ReactNode {
  return (
    <svg
      width={HINT_W}
      height={HINT_H}
      viewBox={`0 0 ${HINT_W} ${HINT_H}`}
      // the colour of a not-yet-complete connection (GraphEdge), as this one would be
      style={{ ...dragHint, marginTop: -HINT_PATHS[bend].y0, color: '#7c7c8c' }}
      aria-hidden
    >
      {REDUCED_MOTION ? (
        // No motion: the arrow simply rests at the end of its path.
        <>
          <path d={HINT_PATHS[bend].line} {...hintStroke} />
          <g transform={`translate(${HINT_PATHS[bend].end})`}>
            <path d={HINT_HEAD} {...hintStroke} />
          </g>
        </>
      ) : (
        <g opacity={0}>
          {/* The tail: a stretch of the path itself running behind the head (a dash moving
              along it), so it bends with the curve rather than trailing straight. */}
          <path
            d={HINT_PATHS[bend].line}
            pathLength={1}
            strokeDasharray={`${HINT_TAIL} 2`}
            {...hintStroke}
          >
            <animate
              attributeName="stroke-dashoffset"
              from={HINT_TAIL}
              to={HINT_TAIL - 1}
              {...hintTiming}
            />
          </path>
          <path d={HINT_HEAD} {...hintStroke}>
            {/* Turned with the curve: the head points along the path wherever it is. */}
            <animateMotion path={HINT_PATHS[bend].line} rotate="auto" {...hintTiming} />
          </path>
          <animate
            attributeName="opacity"
            values="0;1;1;0"
            keyTimes="0;0.15;0.75;1"
            dur={HINT_DUR}
            repeatCount="indefinite"
          />
        </g>
      )}
    </svg>
  )
}
const HINT_W = 40
const HINT_H = 30
// Each path starts level with the handle (y0, which the svg is offset by) and leaves and arrives
// horizontally, so a curve is a smooth S; `end` is its last point (for the reduced-motion arrow).
const HINT_PATHS: Record<Bend, { y0: number; line: string; end: string }> = {
  none: { y0: 15, line: 'M2 15H36', end: '36 15' },
  down: { y0: 2, line: 'M2 2C20 2 18 28 36 28', end: '36 28' },
  up: { y0: 28, line: 'M2 28C20 28 18 2 36 2', end: '36 2' }
}
/** The travelling arrowhead, its tip at the origin pointing along +x (animateMotion turns it to
 *  follow the path). */
const HINT_HEAD = 'M-4.5 -4 0 0 -4.5 4'
/** The tail's length, as a share of the path. */
const HINT_TAIL = 0.45
const HINT_DUR = '1.3s'
/** Head and tail move on the same clock and easing, so the tail stays attached to the head. */
const hintTiming = {
  dur: HINT_DUR,
  repeatCount: 'indefinite',
  calcMode: 'spline',
  keyTimes: '0;1',
  keySplines: '0.4 0 0.2 1'
} as const
const REDUCED_MOTION =
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
const hintStroke = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const
}
