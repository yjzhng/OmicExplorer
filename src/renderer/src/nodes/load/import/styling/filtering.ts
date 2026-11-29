/** The Filtering step's styles: its filter cards (on or off), their controls and numeric
 *  bounds with steppers, the row count, and the preview table with its dropped rows. */
import type { CSSProperties } from 'react'
import { UI } from '../../../../ui/app/theme'
import { MONO } from '../fields'

export const filterStyles: Record<string, CSSProperties> = {
  // ── Filtering stage ──
  // the Filtering step: its filter cards and row count, scrolling once they'd squeeze the preview
  filterList: {
    flex: '0 1 auto',
    minHeight: 0,
    overflowY: 'auto',
    display: 'flex',
    flexDirection: 'column',
    gap: 12
  },
  // …and the preview table below, filling the rest of the pane (never under 180 px)
  filterPreview: { flex: 1, minHeight: 180, display: 'flex', flexDirection: 'column' },
  filterStats: {
    fontSize: 13,
    color: UI.text,
    fontVariantNumeric: 'tabular-nums',
    paddingTop: 4
  },
  removingNum: { color: '#e15759' },
  // Red-tinted background marking a dropped row in the data table.
  removedRow: { background: 'rgba(225,87,89,0.18)' },
  filterCard: {
    border: `1px solid ${UI.border}`,
    borderRadius: 8,
    padding: 12,
    display: 'flex',
    flexDirection: 'column',
    gap: 8,
    background: UI.panelAlt
  },
  // Inactive filter tile: greyed out until its checkbox is ticked (the default).
  filterCardOff: { opacity: 0.55 },
  offText: { color: UI.textMuted },
  // Controls in an inactive tile: dimmed and inert (the checkbox stays clickable).
  controlsOff: { opacity: 0.5, pointerEvents: 'none' },
  filterHead: { display: 'flex', alignItems: 'center', gap: 8 },
  filterName: { fontSize: 13, fontWeight: 700, color: UI.text, fontFamily: MONO },
  filterMeta: { fontSize: 11, color: UI.textMuted },
  // Filter control cluster, pushed to the right end of the tile (wraps right-aligned if long).
  filterControls: {
    marginLeft: 'auto',
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    gap: 8
  },
  // Apply / Reset row beneath the filter cards.
  filterActions: { display: 'flex', alignItems: 'center', gap: 8, paddingTop: 2 },
  filterDirty: { fontSize: 11, color: UI.warn, fontStyle: 'italic' },
  stageTitle: { fontSize: 15, fontWeight: 700, color: UI.text, marginBottom: 2 },
  filterTools: { display: 'flex', gap: 10 },
  filterLink: {
    background: 'transparent',
    color: UI.accent,
    border: 'none',
    padding: 0,
    fontSize: 11,
    fontWeight: 600,
    cursor: 'pointer'
  },
  valueChip: {
    border: '1px solid',
    borderRadius: 12,
    padding: '3px 10px',
    fontSize: 12,
    fontWeight: 600,
    cursor: 'pointer',
    fontVariantNumeric: 'tabular-nums'
  },
  numRow: { display: 'flex', gap: 14 },
  numLabel: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    fontSize: 12,
    color: UI.textMuted
  },
  numInput: {
    width: 100,
    background: UI.panel,
    color: UI.text,
    border: `1px solid ${UI.border}`,
    borderRadius: 5,
    padding: '4px 22px 4px 8px',
    fontSize: 12
  },
  // A bound's ▲ ▼, inside the box's right edge.
  stepWrap: { position: 'relative', display: 'inline-flex' },
  stepBtns: {
    position: 'absolute',
    top: 2,
    bottom: 2,
    right: 2,
    display: 'flex',
    flexDirection: 'column'
  },
  stepBtn: {
    flex: 1,
    width: 16,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 0,
    border: 'none',
    borderRadius: 3,
    background: 'transparent',
    color: UI.textMuted,
    cursor: 'pointer'
  },
  tableTitle: {
    fontSize: 11,
    fontWeight: 700,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    color: UI.textMuted
  }
}
