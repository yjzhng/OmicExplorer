/**
 * The form layout's style table — the workflow column, its step tiles and groups, the add-step
 * tile, and the settings / details / plot columns on the right — and the fade for a drop slot a
 * drag can't reach.
 */
import type { CSSProperties } from 'react'
import { UI } from '../ui/app/theme'

/** How far a slot a drag can't reach is faded — well below the dragged tile's own 0.45, so the
 *  two never read as the same state. */
export const UNREACHABLE_OPACITY = 0.3

export const styles: Record<string, CSSProperties> = {
  // Its host (App's canvasArea) is a flex row, so fill it by flex rather than by block width —
  // without `flex: 1` the view shrinks to its content and the plot never gets the spare width.
  root: { display: 'flex', flex: 1, minWidth: 0, height: '100%', minHeight: 0 },
  column: {
    flex: '0 0 auto',
    // See SideNav: the set width has to include the padding, or the splitter drifts from it.
    boxSizing: 'border-box',
    minHeight: 0,
    display: 'flex',
    flexDirection: 'column',
    padding: '10px 8px'
  },
  heading: {
    fontSize: 11,
    fontWeight: 600,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    color: UI.textMuted,
    padding: '2px 8px 8px'
  },
  tiles: {
    flex: 1,
    minHeight: 0,
    overflowY: 'auto',
    display: 'flex',
    flexDirection: 'column',
    gap: 6
  },
  // The grip on the left (centred top to bottom), the step's rows beside it.
  tile: {
    display: 'flex',
    alignItems: 'center',
    gap: 4,
    // A faint outline on three sides; the left is the category accent, set inline. Each side is its
    // own shorthand: an all-round `border` holding var() leaves its longhands pending substitution,
    // and an accent layered over that doesn't take. The padding is the old box less the outline, so
    // the content sits where it did.
    borderTop: `1px solid ${UI.border}`,
    borderRight: `1px solid ${UI.border}`,
    borderBottom: `1px solid ${UI.border}`,
    borderRadius: 4,
    padding: '6px 7px 6px 4px',
    cursor: 'pointer'
  },
  tileBody: { flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 },
  tileTop: { display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 },
  // Sized to its text (shrinking to ellipsis), so the input/output chip sits right after it.
  tileName: {
    flex: '0 1 auto',
    minWidth: 0,
    fontSize: 13,
    fontWeight: 600,
    color: UI.text,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    cursor: 'text',
    // The rename input's box (a 1px border, set inline, + this padding), so the text doesn't move
    // when the outline shows or when it turns into the input.
    borderRadius: 4,
    padding: '1px 5px'
  },
  // Run pill + status dot, right of the category and name. The min height is the pill's, so the
  // tile doesn't grow when hover brings it in.
  tileSide: { display: 'flex', alignItems: 'center', gap: 6, minHeight: 21, flex: '0 0 auto' },
  // Indented past the drag handle (its width + the row gap) and the name's border + padding, so it
  // lines up with the name's text.
  tileKind: { fontSize: 10, color: UI.textMuted, paddingLeft: 6 },
  // The grip icon in a small box, tinted on hover (app.css).
  handle: {
    width: 12,
    height: 18,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 4,
    cursor: 'grab',
    color: UI.textMuted,
    flex: '0 0 auto'
  },
  nameInput: {
    flex: 1,
    minWidth: 0,
    fontSize: 13,
    fontWeight: 600,
    color: UI.text,
    background: UI.panel,
    border: `1px solid ${UI.accent}`,
    borderRadius: 4,
    padding: '1px 5px'
  },
  chip: {
    fontSize: 9,
    padding: '1px 5px',
    borderRadius: 8,
    border: `1px solid ${UI.border}`,
    color: UI.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.3,
    flex: '0 0 auto'
  },
  btn: {
    padding: '3px 9px',
    borderRadius: 5,
    border: `1px solid ${UI.border}`,
    background: UI.panel,
    color: UI.text,
    fontSize: 11,
    cursor: 'pointer',
    flex: '0 0 auto'
  },
  error: { fontSize: 11, color: '#e15759' },
  note: { fontSize: 11, color: UI.warn },
  // A group: a shaded block holding its steps (and groups) under a header; nesting indents.
  group: {
    display: 'flex',
    flexDirection: 'column',
    gap: 6,
    padding: '4px 6px 2px 8px',
    borderRadius: 6,
    background: `color-mix(in srgb, ${UI.text} 5%, transparent)`
  },
  groupHead: { display: 'flex', alignItems: 'center', gap: 4, minHeight: 22, cursor: 'pointer' },
  fold: {
    width: 18,
    height: 18,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 0,
    border: 'none',
    background: 'transparent',
    cursor: 'pointer',
    flex: '0 0 auto'
  },
  groupName: {
    flex: '0 1 auto',
    minWidth: 0,
    fontSize: 12,
    fontWeight: 700,
    color: UI.textMuted,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    cursor: 'text',
    padding: '1px 5px',
    borderRadius: 4
  },
  groupNote: { fontSize: 11, color: UI.textMuted, whiteSpace: 'nowrap', flex: '0 0 auto' },
  // The drop slot at a group's end: thin, its top border the drop indicator.
  groupTail: { height: 4, borderTop: '2px solid transparent', marginTop: -6 },
  pickBar: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    padding: '8px 4px 0',
    borderTop: `1px solid ${UI.border}`,
    marginTop: 6
  },
  pickCount: { flex: 1, fontSize: 11, fontWeight: 700, color: UI.textMuted, whiteSpace: 'nowrap' },
  // Border only — no height of its own, so the add tile keeps the same gap as the tiles above.
  tailDrop: { borderTop: '2px solid transparent', paddingTop: 2 },
  addTile: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    padding: '12px 10px',
    border: `1px dashed ${UI.border}`,
    borderRadius: 6,
    color: UI.textMuted,
    fontSize: 12,
    cursor: 'pointer'
  },
  picker: { width: '100%', maxWidth: 'none' },
  settings: { flex: 1, minWidth: 0, overflow: 'auto', padding: 12 },
  // Beside a details column: a set width instead of the spare space, which goes to the window.
  // border-box so the width includes the padding, as the splitter assumes.
  settingsBeside: { flex: '0 0 auto', boxSizing: 'border-box' },
  // Padded like the settings column, so the docked window sits in it as the same kind of card.
  details: {
    flex: 1,
    minWidth: 0,
    minHeight: 0,
    display: 'flex',
    overflow: 'hidden',
    padding: 12
  },
  plot: {
    flex: 1,
    minWidth: 0,
    minHeight: 0,
    display: 'flex',
    flexDirection: 'column',
    gap: 8,
    padding: 12
  },
  facets: { display: 'flex' },
  plotBody: { flex: 1, minHeight: 0 },
  empty: { padding: 24, color: UI.textMuted, fontSize: 13 }
}
