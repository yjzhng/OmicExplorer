/** The canvas tile's styles: its card, header and body, the connection handles (and the hovered
 *  output's "+"), a plot group's subcards, the group-edit tick and wash, and the detail panel's
 *  float. */
import type { CSSProperties } from 'react'
import { UI } from '../../ui/app/theme'
import { TILE_STRIP } from '../dialogs/NodeConfigPanel'

// Connection handles: enlarge React Flow's default ~6px dots so the edge
// attach/detach points between step tiles are easier to see and grab. Fill/stroke
// use theme vars so they invert in dark mode (light dot + dark ring, and vice versa).
export const handleStyle: CSSProperties = {
  width: 12,
  height: 12,
  background: UI.bg,
  border: `2px solid ${UI.textMuted}`
}
// The output handle while its tile is hovered: larger, filled, carrying a "+".
export const handlePlus: CSSProperties = {
  width: 18,
  height: 18,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center'
}
export const plusGlyph: CSSProperties = { display: 'block', pointerEvents: 'none' }

/** A tile or group in the group being edited: a green tick at its top right (its outline green). */
export const inBadge: CSSProperties = {
  position: 'absolute',
  top: -11,
  right: -11,
  width: 22,
  height: 22,
  borderRadius: 11,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  color: '#fff',
  background: UI.ok,
  pointerEvents: 'none',
  zIndex: 3
}
/** Over a tile in the group being edited: the accent, see-through, as the edited group's frame is
 *  washed (FrameNode) — over everything in the tile, under its tick. */
export const inWash: CSSProperties = {
  position: 'absolute',
  inset: 0,
  borderRadius: 'inherit',
  background: `color-mix(in srgb, ${UI.accent} 10%, transparent)`,
  pointerEvents: 'none',
  zIndex: 2
}
export const card: CSSProperties = {
  width: 230,
  background: UI.panel,
  border: `1px solid ${UI.border}`,
  // The category strip: only its width here. Its colour is set per tile (borderTopColor, inline) —
  // a `borderTop` shorthand would carry a colour of its own, and any update to it reset the strip
  // to that colour without the tile's being reapplied.
  borderTopWidth: TILE_STRIP,
  borderRadius: 8,
  color: UI.text,
  fontSize: 12,
  boxShadow: '0 2px 10px rgba(0,0,0,0.3)'
}
/** The return cue's layer: the card's own outline, drawing the halo around it, never in the way. */
export const tileCue: CSSProperties = {
  position: 'absolute',
  // the card's outer edge (its border, and the thicker accent strip on top), so the halo rings it
  inset: `-${TILE_STRIP}px -1px -1px -1px`,
  borderRadius: 8,
  pointerEvents: 'none',
  // at rest unseen; the cue fades it in (app.css oe-cue)
  opacity: 0
}
export const header: CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'flex-start',
  padding: '7px 10px',
  borderBottom: `1px solid ${UI.border}`
}
// flex:1 + minWidth:0 so the title column (and the rename input inside it) shares the header width
// and shrinks — otherwise a fixed-width input grows the column and shoves the run/status cluster.
export const titleWrap: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 1,
  flex: 1,
  minWidth: 0
}
// Header right cluster: the run chip (on hover) and the always-on status dot. The fixed
// minHeight matches the run chip so the dot keeps its vertical position whether or not the
// chip is present (otherwise the taller chip re-centers the dot when it appears).
/** The jump to a plot tile's Results tab: an icon chip, the run chip's shape. */
export const resultsJump: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  border: '1px solid',
  background: 'transparent',
  borderRadius: 10,
  padding: '3px 7px',
  cursor: 'pointer'
}
export const headerRight: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  flexShrink: 0,
  minHeight: 21
}
export const catTag: CSSProperties = {
  fontSize: 9,
  fontWeight: 700,
  textTransform: 'uppercase',
  letterSpacing: 0.6
}
// Type subtitle, shown under a user-given name (the intrinsic kind label, e.g. "Compare").
export const typeSub: CSSProperties = { fontSize: 10, color: UI.textMuted, fontWeight: 500 }
export const body: CSSProperties = { padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }
// The plot group's fold toggle, beside its add-plots menu on the canvas.
export const foldBtn: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  flex: '0 0 auto',
  width: 20,
  height: 20,
  padding: 0,
  border: 'none',
  borderRadius: 4,
  background: 'transparent',
  color: UI.textMuted,
  cursor: 'pointer'
}
export const subList: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 5 }
// A plot card's own Run chip, over the card's right end (vertically centred).
export const subRun: CSSProperties = {
  position: 'absolute',
  right: 6,
  top: '50%',
  transform: 'translateY(-50%)',
  display: 'flex'
}
export const subCard: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  width: '100%',
  textAlign: 'left',
  border: `1px solid ${UI.border}`,
  borderRadius: 6,
  padding: '6px 8px',
  cursor: 'pointer',
  color: UI.text
}
export const subLabel: CSSProperties = { fontSize: 12, fontWeight: 600 }
export const grip: CSSProperties = {
  color: UI.textMuted,
  fontSize: 11,
  cursor: 'grab',
  flex: '0 0 auto'
}
// A drop-target line shown in the gap between subcards while dragging. Negative margin
// pulls it into the flex gap so it reads as a divider, not an added row.
export const dropLine: CSSProperties = {
  height: 2,
  margin: '-2px 2px',
  borderRadius: 1,
  background: UI.accent,
  pointerEvents: 'none'
}
/** Detail panel float: in the React Flow container, above the canvas — over the tiles (the
 *  renderer's z 4, drawn after it), under React Flow's own panels (z 5). Placed in screen px beside
 *  its tile (see panelAt). */
export const configFloat: CSSProperties = {
  position: 'absolute',
  zIndex: 4,
  cursor: 'default'
}
