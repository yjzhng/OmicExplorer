/** The Columns step's styles: the data-file picker and the clickable column headers, each its
 *  role stacked over its name. */
import type { CSSProperties } from 'react'
import { UI } from '../../../../ui/app/theme'
import { MONO } from '../fields'

export const columnStyles: Record<string, CSSProperties> = {
  // Chip-style select for swapping the source data file inside the wizard.
  // The Columns step's data-file dropdown (the app's Select fills this slot).
  // The data-file list's "Generated files" heading (an unselectable option).
  fileGroupHead: {
    fontSize: 10,
    fontWeight: 600,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    color: UI.textMuted
  },
  // A data file's folder, before its name in the data-file list.
  // Fainter than muted text, so the file name leads (opacity, so it also fades on a highlighted row).
  fileDir: { color: UI.textMuted, opacity: 0.6 },
  fileSelect: { display: 'inline-flex', flex: '0 1 360px', minWidth: 160 },
  chipCount: {
    marginLeft: 2,
    fontSize: 10,
    fontWeight: 700,
    opacity: 0.75,
    fontVariantNumeric: 'tabular-nums'
  },
  // Clickable column header for the step-1 classifier: centred, with the role label stacked above
  // the column name (like the ruler labels over the condition step).
  colHead: {
    textAlign: 'center',
    // Name centres vertically in the cell; the field label is lifted out of flow (below) and
    // pinned to the top, with the top padding reserving its row. NB: no `position` here — that
    // would override the sticky header's `position: sticky` and break stickiness.
    verticalAlign: 'middle',
    padding: '17px 10px 6px',
    userSelect: 'none',
    // Wide enough to fit the widest role label (METADATA), since the label is out of flow and so
    // doesn't push the fit-to-content width of a short-named column.
    minWidth: 82,
    maxWidth: 200
  },
  // Absolutely pinned to the top of the header cell (the sticky `th` is its containing block), so
  // labels line up along one row regardless of how tall each header wraps. Inert to the pointer so
  // it never blocks the header click/drag.
  colRole: {
    position: 'absolute',
    top: 4,
    left: 0,
    right: 0,
    textAlign: 'center',
    whiteSpace: 'nowrap',
    fontSize: 10,
    fontWeight: 700,
    lineHeight: 1.3,
    letterSpacing: 0.3,
    textTransform: 'uppercase',
    pointerEvents: 'none'
  },
  // Wrap long headers (e.g. run file paths), breaking unbroken strings so a long path folds
  // in-column; centred horizontally (vertical centring comes from the cell's middle alignment).
  colName: {
    color: UI.text,
    fontSize: 12,
    fontFamily: MONO,
    textAlign: 'center',
    whiteSpace: 'normal',
    overflowWrap: 'anywhere',
    wordBreak: 'break-word'
  }
}
