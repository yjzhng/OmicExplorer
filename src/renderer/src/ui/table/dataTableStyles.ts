/** The data table's styles: toolbar, scroller and its edge fades, header and cells, footer, and
 *  the column menu. */
import type { CSSProperties } from 'react'
import { UI } from '../app/theme'

export const styles: Record<string, CSSProperties> = {
  wrap: { display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 },
  toolbar: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '6px 10px',
    borderBottom: `1px solid ${UI.border}`,
    flex: '0 0 auto'
  },
  search: {
    width: '100%',
    boxSizing: 'border-box',
    background: UI.panelAlt,
    color: UI.text,
    border: `1px solid ${UI.border}`,
    borderRadius: 5,
    // room on the left for the magnifier
    padding: '4px 9px 4px 26px',
    fontSize: 12
  },
  reset: {
    flex: '0 0 auto',
    background: UI.panelAlt,
    color: UI.text,
    border: `1px solid ${UI.border}`,
    borderRadius: 5,
    padding: '4px 12px',
    fontSize: 11,
    fontWeight: 600,
    cursor: 'pointer'
  },
  selBtn: {
    flex: '0 0 auto',
    background: UI.panelAlt,
    color: UI.text,
    border: `1px solid ${UI.border}`,
    borderRadius: 5,
    padding: '4px 10px',
    fontSize: 11,
    fontWeight: 600,
    cursor: 'pointer',
    whiteSpace: 'nowrap'
  },
  selBtnOn: { background: UI.accent, color: UI.accentText, border: `1px solid ${UI.accent}` },
  caption: { padding: '6px 10px', color: UI.textMuted, fontSize: 12, flex: '0 0 auto' },
  scrollBox: {
    position: 'relative',
    flex: 1,
    minHeight: 0,
    display: 'flex',
    flexDirection: 'column'
  },
  scroll: { overflow: 'auto', flex: 1, minHeight: 0 },
  fade: { position: 'absolute', left: 0, right: 0, height: 18, pointerEvents: 'none', zIndex: 2 },
  fadeTop: { background: `linear-gradient(to bottom, ${UI.panel}, transparent)` },
  fadeBottom: { background: `linear-gradient(to top, ${UI.panel}, transparent)` },
  table: {
    borderCollapse: 'collapse',
    width: '100%',
    fontSize: 12,
    fontVariantNumeric: 'tabular-nums'
  },
  th: {
    position: 'sticky',
    top: 0,
    background: UI.panelAlt,
    color: UI.text,
    padding: '6px 10px',
    // The rule under the header as an inset shadow, not a border: with collapsed borders a sticky
    // cell's border stays behind in the table, leaving a 1px slit the rows show through.
    boxShadow: `inset 0 -1px 0 ${UI.border}`,
    whiteSpace: 'nowrap',
    // multi-line labels grow the header row; keep single-line ones on its bottom line
    verticalAlign: 'bottom',
    cursor: 'pointer',
    userSelect: 'none',
    zIndex: 1
  },
  thInner: { display: 'inline-flex', alignItems: 'center', gap: 4 },
  thLines: {
    display: 'inline-grid',
    gridTemplateColumns: 'auto auto',
    columnGap: 4,
    alignItems: 'baseline',
    lineHeight: 1.25
  },
  thKey: {
    justifySelf: 'end',
    fontSize: 9,
    fontWeight: 400,
    color: UI.textMuted,
    opacity: 0.8
  },
  thValue: { justifySelf: 'start' },
  thLabel: {
    display: 'inline-flex',
    flexDirection: 'column',
    alignItems: 'center',
    lineHeight: 1.25
  },
  caret: { fontSize: 8, opacity: 0.55 },
  filterDot: {
    width: 6,
    height: 6,
    borderRadius: '50%',
    background: UI.accent,
    display: 'inline-block'
  },
  td: {
    padding: '4px 10px',
    color: UI.text,
    borderBottom: `1px solid ${UI.border}`,
    whiteSpace: 'nowrap'
  },
  // zero height: no vertical padding, border or line box; still as wide as its text
  footer: {
    padding: '6px 10px',
    color: UI.textMuted,
    fontSize: 11,
    borderTop: `1px solid ${UI.border}`,
    flex: '0 0 auto'
  },
  // popover
  menu: {
    position: 'fixed',
    zIndex: 4000,
    background: UI.panel,
    border: `1px solid ${UI.border}`,
    borderRadius: 8,
    boxShadow: '0 8px 30px rgba(0,0,0,0.55)',
    padding: 8,
    display: 'flex',
    flexDirection: 'column',
    gap: 6
  },
  menuRow: { display: 'flex', gap: 6 },
  sortBtn: {
    flex: 1,
    background: 'transparent',
    color: UI.text,
    border: `1px solid ${UI.border}`,
    borderRadius: 5,
    padding: '4px 6px',
    fontSize: 11,
    fontWeight: 600,
    cursor: 'pointer',
    whiteSpace: 'nowrap'
  },
  sortActive: { background: UI.accent, color: UI.accentText, border: `1px solid ${UI.accent}` },
  menuDivider: { height: 1, background: UI.border, margin: '2px 0' },
  menuBody: { display: 'flex', flexDirection: 'column', gap: 6 },
  // the value checklist: its list scrolls within the menu
  menuChecklist: { display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 340, minHeight: 0 },
  menuLabel: {
    fontSize: 10,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    color: UI.textMuted
  },
  rangeRow: { display: 'flex', alignItems: 'center', gap: 6 },
  rangeDash: { color: UI.textMuted },
  numInput: {
    width: '100%',
    minWidth: 0,
    background: UI.panelAlt,
    color: UI.text,
    border: `1px solid ${UI.border}`,
    borderRadius: 4,
    padding: '3px 6px',
    fontSize: 12,
    boxSizing: 'border-box'
  },
  clearBtn: {
    background: 'transparent',
    color: UI.accent,
    border: `1px solid ${UI.border}`,
    borderRadius: 5,
    padding: '3px 8px',
    fontSize: 11,
    fontWeight: 600,
    cursor: 'pointer',
    alignSelf: 'flex-start'
  }
}
