/** The Curve fit window's styles: the type chip and its menu, the baseline grid (its sticky header
 *  chips, position pills and spacing), the fading scroll box and the preview's formula. */
import type { CSSProperties } from 'react'
import { UI } from '../../../ui/app/theme'

export const GAP = 8
/** between the time chips and the grid box */
export const COL_GAP = 6
export const PILL: Record<'base' | 'point' | 'idle' | 'none', CSSProperties> = {
  base: { background: UI.accent, borderColor: UI.accent },
  point: { background: 'rgba(63,174,90,0.16)', borderColor: UI.ok, color: UI.ok },
  idle: {},
  none: { borderStyle: 'dashed', color: UI.border }
}
export const styles: Record<string, CSSProperties> = {
  typeChip: {
    flex: 'none',
    fontSize: 10,
    fontWeight: 600,
    lineHeight: '14px',
    padding: '1px 6px',
    borderRadius: 9,
    border: `1px solid ${UI.border}`,
    background: 'transparent',
    color: UI.textMuted,
    whiteSpace: 'nowrap'
  },
  typeMenu: {
    position: 'fixed',
    zIndex: 4100,
    background: UI.panelAlt,
    border: `1px solid ${UI.border}`,
    borderRadius: 6,
    boxShadow: '0 6px 20px rgba(0,0,0,0.45)',
    padding: 4,
    display: 'flex',
    flexDirection: 'column',
    minWidth: 150
  },
  typeItem: {
    background: 'transparent',
    border: 'none',
    borderRadius: 4,
    color: UI.text,
    fontSize: 12,
    textAlign: 'left',
    padding: '4px 8px',
    cursor: 'pointer'
  },
  typeNote: { fontSize: 11, color: UI.textMuted, padding: '4px 8px 2px', maxWidth: 220 },
  single: { fontSize: 12, color: UI.textMuted },
  chips: { display: 'flex', flexWrap: 'wrap', gap: 4 },
  // the grid: its chips stuck top / left as it scrolls; the axis titles outside, around the box
  gframe: {
    display: 'grid',
    gridTemplateColumns: 'auto minmax(0, 1fr)',
    gridTemplateAreas: '". top" "side scroll"',
    columnGap: 10,
    rowGap: 8,
    minWidth: 0
  },
  gtitle: { fontSize: 13, fontWeight: 700, color: UI.text, textAlign: 'center', paddingBottom: 2 },
  vertical: { display: 'inline-block', writingMode: 'vertical-rl', transform: 'rotate(180deg)' },
  // as wide as the column (tracks grow), never narrower than the chips (then it scrolls)
  ginner: {
    display: 'grid',
    gridTemplateColumns: 'auto auto',
    gridTemplateAreas: '"corner cols" "rows box"',
    columnGap: COL_GAP,
    rowGap: 4,
    width: 'max-content'
  },
  sticky: { position: 'sticky', zIndex: 2, background: UI.panel },
  cols: { display: 'grid', columnGap: GAP, padding: `0 ${GAP + 1}px` },
  rowsHead: { display: 'flex' },
  rows: {
    display: 'grid',
    gridAutoRows: 22,
    rowGap: GAP,
    padding: `${GAP + 1}px 0`,
    alignContent: 'start'
  },
  head: { display: 'flex', alignItems: 'center', justifyContent: 'center' },
  // the positions show the result, they aren't controls: the box's contents take the disabled look
  box: {
    display: 'grid',
    gridAutoRows: 22,
    gap: GAP,
    padding: GAP,
    border: `1px solid ${UI.border}`,
    borderRadius: 8,
    background: UI.panelAlt
  },
  pos: { display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: 0.4 },
  pill: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    height: 22,
    borderRadius: 999,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: UI.border,
    background: UI.bg,
    fontSize: 12,
    fontWeight: 600,
    verticalAlign: 'middle'
  },
  split: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 3fr)',
    borderTop: `1px solid ${UI.border}`
  },
  noRule: { borderTop: 'none' },
  rightCol: { borderLeft: `1px solid ${UI.border}`, minWidth: 0 },
  headTip: { marginLeft: 6 },
  fade: { position: 'absolute', height: 18, pointerEvents: 'none', zIndex: 4 },
  fadeV: { position: 'absolute', width: 18, pointerEvents: 'none', zIndex: 4 },
  fadeTop: { background: `linear-gradient(to bottom, ${UI.panel}, transparent)` },
  fadeBottom: { background: `linear-gradient(to top, ${UI.panel}, transparent)` },
  fadeLeft: { background: `linear-gradient(to right, ${UI.panel}, transparent)` },
  fadeRight: { background: `linear-gradient(to left, ${UI.panel}, transparent)` },
  fitAlone: { padding: '0 16px 12px' },
  formula: { fontSize: 12, color: UI.text, fontFamily: 'ui-monospace, monospace' },
  formulaNote: {
    fontFamily: 'inherit',
    color: UI.textMuted,
    fontWeight: 400,
    marginTop: 2,
    fontSize: 11
  }
}
