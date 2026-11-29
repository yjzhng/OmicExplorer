/**
 * The Settings dialog's styles: the modal and its scrim, the section nav, and each pane's rows
 * (palettes, accent swatches, layout tiles, plot defaults, updates and About).
 */
import type { CSSProperties } from 'react'
import { UI } from '../ui/app/theme'

export const settingsStyles: Record<string, CSSProperties> = {
  // Settings dialog (centred modal) + its dark scrim.
  dialogScrim: { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 60 },
  settingsModal: {
    // Centred by its margins, not translate(-50%, -50%): a transform can leave the window on half a
    // pixel (88vh is rarely whole), and on a 1× screen everything drawn in its own layer there — a
    // pane scrolling a sticky table header — goes blurry. Layout positions snap to whole pixels.
    position: 'fixed',
    inset: 0,
    margin: 'auto',
    // Roomy enough for the widest pane — Plots holds a whole tile config panel (group table,
    // highlight blocks, axes), which was cramped in the old 540×380 card.
    width: 760,
    maxWidth: '94vw',
    height: 620,
    maxHeight: '88vh',
    display: 'flex',
    flexDirection: 'column',
    background: UI.panel,
    border: `1px solid ${UI.border}`,
    borderRadius: 10,
    boxShadow: '0 20px 60px rgba(0,0,0,0.5)',
    zIndex: 61,
    overflow: 'hidden'
  },
  settingsModalHead: {
    display: 'flex',
    alignItems: 'center',
    padding: '12px 16px',
    borderBottom: `1px solid ${UI.border}`,
    background: UI.panelAlt,
    flex: '0 0 auto'
  },
  settingsModalTitle: { fontWeight: 700, fontSize: 14, color: UI.text },
  settingsClose: {
    marginLeft: 'auto',
    background: 'transparent',
    border: 'none',
    color: UI.textMuted,
    fontSize: 14,
    cursor: 'pointer',
    padding: 4,
    lineHeight: 1
  },
  settingsBody: { display: 'flex', flex: 1, minHeight: 0 },
  settingsNav: {
    flex: '0 0 160px',
    borderRight: `1px solid ${UI.border}`,
    padding: 8,
    display: 'flex',
    flexDirection: 'column',
    gap: 2,
    overflow: 'auto',
    background: UI.panelAlt
  },
  settingsNavItem: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    textAlign: 'left',
    border: 'none',
    borderRadius: 6,
    padding: '8px 10px',
    fontSize: 13,
    fontWeight: 600,
    cursor: 'pointer'
  },
  settingsNavDot: {
    width: 7,
    height: 7,
    borderRadius: '50%',
    background: '#3b82f6',
    flex: '0 0 auto'
  },
  settingsContent: { flex: 1, minWidth: 0, overflow: 'auto', padding: '16px 20px' },
  settingsContentTitle: { margin: '0 0 14px', fontSize: 15, fontWeight: 700, color: UI.text },
  settingsSection: { padding: 12 },
  settingsLabel: {
    fontSize: 11,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    color: UI.textMuted,
    marginBottom: 8,
    fontWeight: 700
  },
  settingsHint: { marginTop: 8, fontSize: 11, color: UI.textMuted },
  // two fields side by side (Export: format, then resolution), wrapping when narrow
  settingsInline: { display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: 24 },
  settingsSubTitle: { fontSize: 12, fontWeight: 700, color: UI.text, marginBottom: 10 },
  // Settings › Customisation › Palettes: a role's name (and its (i)) left of its selector.
  // Top-aligned (a builder runs several lines), the label nudged down to a selector's text line.
  paletteRow: { display: 'flex', alignItems: 'flex-start', gap: 10, marginBottom: 8 },
  paletteRowLabel: {
    fontSize: 12,
    color: UI.textMuted,
    width: 160,
    flex: '0 0 160px',
    paddingTop: 5
  },
  // Settings › Appearance › Accent colour: a swatch per choice, the chosen one ringed in its colour.
  accentRow: { display: 'flex', flexWrap: 'wrap', gap: 8 },
  accentSwatch: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    padding: '4px 10px 4px 6px',
    borderRadius: 999,
    border: `1px solid ${UI.border}`,
    background: 'transparent',
    color: UI.text,
    cursor: 'pointer',
    outlineOffset: 1
  },
  accentDot: { width: 14, height: 14, borderRadius: '50%', flex: 'none' },
  accentLabel: { fontSize: 12 },
  // Settings › Appearance › Layout: two large side-by-side choices, glyph over name over description.
  layoutTiles: { display: 'flex', gap: 12, flexWrap: 'wrap' },
  layoutTile: {
    flex: '1 1 180px',
    maxWidth: 240,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 8,
    padding: '18px 14px 14px',
    borderRadius: 10,
    color: UI.text,
    cursor: 'pointer',
    textAlign: 'center'
  },
  layoutTileTitle: { fontSize: 13, fontWeight: 700 },
  layoutTileText: { fontSize: 11, color: UI.textMuted, lineHeight: 1.4 },
  /** the plot-defaults block: its type picker, and the tile config panel under it */
  // Plot defaults: a section (a rule above it), and its options as rows — the name in a fixed
  // column on the left, the control on the right.
  defaultsSection: { borderTop: `1px solid ${UI.border}`, marginTop: 18, paddingTop: 16 },
  settingRowControl: {
    flex: 1,
    minWidth: 0,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: 6
  },
  defaultsPick: { width: '100%', maxWidth: 320, display: 'flex' },
  defaultsSelect: {
    background: UI.panelAlt,
    color: UI.text,
    border: `1px solid ${UI.border}`,
    borderRadius: 6,
    padding: '5px 8px',
    fontSize: 12
  },
  defaultsReset: {
    background: 'transparent',
    color: UI.textMuted,
    border: 'none',
    padding: 0,
    fontSize: 11,
    textDecoration: 'underline',
    cursor: 'pointer'
  },
  // The plot order: a column of draggable rows.
  defaultOrder: { width: '100%', maxWidth: 320, display: 'flex', flexDirection: 'column', gap: 4 },
  defaultOrderRow: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '5px 8px',
    border: `1px solid ${UI.border}`,
    borderRadius: 6,
    background: UI.panelAlt,
    fontSize: 12,
    cursor: 'grab',
    userSelect: 'none'
  },
  defaultOrderGrip: { color: UI.textMuted, fontSize: 12 },
  defaultOrderNum: { color: UI.textMuted, fontSize: 11, minWidth: 12, textAlign: 'right' },
  defaultsPanel: {
    border: `1px solid ${UI.border}`,
    borderRadius: 8,
    overflow: 'hidden',
    marginTop: 8
  },
  settingsFieldLabel: {
    fontSize: 11,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    color: UI.textMuted,
    marginBottom: 6
  },
  // Settings › About › Updates: the Check now button and what it found, in a line
  updateActions: { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 12 },
  updateButton: {
    background: UI.panelAlt,
    border: `1px solid ${UI.border}`,
    borderRadius: 4,
    padding: '4px 12px',
    fontSize: 12,
    color: UI.text,
    cursor: 'pointer'
  },
  aboutMuted: { fontSize: 12, color: UI.textMuted },
  /** Update now / Restart to update */
  updatePrimary: {
    background: UI.accent,
    border: 'none',
    borderRadius: 4,
    padding: '4px 12px',
    fontSize: 12,
    fontWeight: 600,
    color: '#fff',
    cursor: 'pointer',
    marginLeft: 6
  },
  /** the download's progress */
  updateBar: {
    display: 'inline-block',
    width: 120,
    height: 6,
    borderRadius: 3,
    background: UI.border,
    overflow: 'hidden'
  },
  updateBarFill: { display: 'block', height: '100%', background: UI.accent },
  aboutUpdate: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    fontSize: 12,
    fontWeight: 600,
    color: UI.text
  },
  aboutDot: {
    width: 7,
    height: 7,
    borderRadius: '50%',
    background: '#3b82f6',
    flex: '0 0 auto'
  },
  // inline with the update row's text (no offset of its own, so it sits on the same line)
  aboutLink: {
    display: 'inline-block',
    fontSize: 12,
    color: UI.accent,
    textDecoration: 'underline',
    cursor: 'pointer'
  },
  silenceRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 12,
    paddingTop: 10,
    borderTop: `1px solid ${UI.border}`,
    fontSize: 12,
    color: UI.textMuted,
    cursor: 'pointer'
  }
}
