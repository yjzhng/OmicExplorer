/** The step tables' styles: the grid with its sticky header and resizable cells, and the
 *  samplesheet's editable cells — units, added columns, and the matched-text input. */
import type { CSSProperties } from 'react'
import { UI } from '../../../../ui/app/theme'
import { TABLE } from '../../../../ui/table/tableStyles'

export const tableStyles: Record<string, CSSProperties> = {
  // the shared table cells (ui/table/ScrollFade)
  grid: TABLE.grid,
  th: TABLE.th,
  td: TABLE.td,
  // Fit to content by default; when a column is narrowed the sample name clips with an ellipsis.
  sampleCell: { whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' },
  clip: TABLE.clip,
  // Drag handle on a header's right edge to resize its column: a wide invisible hit area with a
  // visible 2px grip line centred on the column boundary.
  resizer: {
    position: 'absolute',
    top: 0,
    right: -5,
    width: 10,
    height: '100%',
    cursor: 'col-resize',
    userSelect: 'none',
    zIndex: 1,
    background: `linear-gradient(to right, transparent 4.5px, ${UI.border} 4.5px, ${UI.border} 5.5px, transparent 5.5px)`
  },
  cellWithUnit: { display: 'flex', alignItems: 'center', gap: 4 },
  condName: { display: 'inline-flex', alignItems: 'center' },
  // A condition's header: its cat / num chip above its name.
  headStack: { display: 'inline-flex', flexDirection: 'column', alignItems: 'flex-start', gap: 3 },
  // The empty column for adding a condition: dashed, faint, its name box in the header.
  addColHead: { verticalAlign: 'bottom', borderLeft: `1px dashed ${UI.border}` },
  addColCell: { borderLeft: `1px dashed ${UI.border}`, background: 'transparent' },
  addColInput: {
    width: '100%',
    boxSizing: 'border-box',
    fontSize: 12,
    padding: '3px 6px',
    border: `1px dashed ${UI.border}`,
    borderRadius: 4,
    background: 'transparent',
    color: UI.text
  },
  addColErr: { display: 'block', fontSize: 11, fontWeight: 400, color: UI.err, marginTop: 2 },
  // A bare text button (the "+ condition" column header).
  colToggle: {
    background: 'none',
    border: 'none',
    padding: 0,
    font: 'inherit',
    color: 'inherit',
    textAlign: 'inherit'
  },
  cellUnit: { flex: '0 0 auto', fontSize: 11, color: UI.textMuted, whiteSpace: 'nowrap' },
  // MatchInput: its wrapper, the mirror over the input, and a found range's highlight.
  matchWrap: { position: 'relative', display: 'inline-flex' },
  matchMirror: {
    position: 'absolute',
    inset: 0,
    boxSizing: 'border-box',
    display: 'flex',
    alignItems: 'center',
    borderStyle: 'solid',
    borderColor: 'transparent',
    whiteSpace: 'pre',
    overflow: 'hidden',
    color: 'transparent',
    pointerEvents: 'none'
  },
  matchMark: {
    background: `color-mix(in srgb, ${UI.warn} 45%, transparent)`,
    color: 'transparent',
    borderRadius: 2
  },
  cellMatched: { background: `color-mix(in srgb, ${UI.warn} 35%, ${UI.panel})` },
  cellInput: {
    boxSizing: 'border-box',
    background: UI.panel,
    color: UI.text,
    border: `1px solid ${UI.border}`,
    borderRadius: 3,
    padding: '3px 5px',
    fontSize: 12
  }
}
