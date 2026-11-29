/**
 * The canvas's floating controls: the "+ New step" button and the ghost tile that follows the
 * pointer while placing one, and the direction pad that pans the view without scroll input.
 */
import { Panel } from '@xyflow/react'
import { type MouseEvent as ReactMouseEvent, useState } from 'react'
import { UI } from '../ui/app/theme'
import { styles } from './styles'

/** Bottom-center "New step" button; toggles placement mode (becomes "Cancel" while placing). */
export function NewStep({
  placing,
  onToggle
}: {
  placing: boolean
  onToggle: (e: ReactMouseEvent) => void
}) {
  return (
    <Panel position="bottom-center">
      <button
        className="new-step-btn"
        data-tour="new-step"
        style={{ ...styles.newStepBtn, ...(placing ? styles.newStepBtnActive : {}) }}
        onClick={onToggle}
      >
        {placing ? 'Cancel' : '+ New step'}
      </button>
    </Panel>
  )
}
/** Dashed ghost tile that follows the cursor while placing a new step. */
export function PlacementGhost({ x, y }: { x: number; y: number }) {
  return <div style={{ ...styles.ghost, left: x, top: y }}>+ New step</div>
}
/** Bottom-right direction pad — four house-shaped wedges (a 24×24 square fused to a
 *  right-angled 45-45-90 triangle roof, whose hypotenuse is the square's side) whose
 *  pointy ends meet at the centre; pans the canvas for users without scroll input.
 *  Rounded corners come from the fill+round-join trick (clip-path can't round corners). */
export function PanControls({ onPan }: { onPan: (dx: number, dy: number) => void }) {
  const STEP = 150
  const [hover, setHover] = useState<string | null>(null)
  // Base house pointing DOWN toward the centre: 24×24 square (y 11→35), then a right-angle
  // roof whose base (hypotenuse) is 24 wide and apex sits 12 below (half the base) at
  // (50,47) — a 90° tip, 45° base angles. Each button rotates this around the pad centre.
  const HOUSE = 'M38 11 L62 11 L62 35 L50 47 L38 35 Z'
  // A small arrow near the OUTER edge of the square, pointing outward (= the pan
  // direction), so each button shows which way it moves the view.
  const ARROW = 'M50 13 L57 23 L43 23 Z'
  const GAP = 6 // nudge each house outward (local −y) so a small gap opens at the centre
  const dirs = [
    { k: 'u', deg: 0, dx: 0, dy: STEP, t: 'Pan up' },
    { k: 'r', deg: 90, dx: -STEP, dy: 0, t: 'Pan right' },
    { k: 'd', deg: 180, dx: 0, dy: -STEP, t: 'Pan down' },
    { k: 'l', deg: 270, dx: STEP, dy: 0, t: 'Pan left' }
  ]
  return (
    <Panel position="bottom-right">
      <svg width={58} height={58} viewBox="0 0 100 100" style={{ overflow: 'visible' }}>
        {dirs.map((d) => {
          // Faint OPAQUE house (fill == stroke, so the round-join corners don't double
          // up into a visible outline the way a translucent fill+stroke did); the arrow
          // carries the direction and stays brighter than the house.
          const col = hover === d.k ? UI.textMuted : UI.border
          return (
            <g
              key={d.k}
              // translate (local −y = outward) is applied before the rotation, so every
              // house shifts away from the centre along its own arm by the same GAP, and
              // the arrow rotates with it to point outward.
              transform={`rotate(${d.deg} 50 50) translate(0 ${-GAP})`}
              style={{ cursor: 'pointer' }}
              onMouseEnter={() => setHover(d.k)}
              onMouseLeave={() => setHover((h) => (h === d.k ? null : h))}
              onClick={() => onPan(d.dx, d.dy)}
            >
              <title>{d.t}</title>
              <path d={HOUSE} fill={col} stroke={col} strokeWidth={5} strokeLinejoin="round" />
              <path
                d={ARROW}
                fill={hover === d.k ? UI.text : UI.textMuted}
                style={{ pointerEvents: 'none' }}
              />
            </g>
          )
        })}
      </svg>
    </Panel>
  )
}
