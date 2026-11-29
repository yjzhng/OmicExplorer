/**
 * The pipeline canvas's styles: its area and page stage, the floating "+ New step" and results
 * buttons, the pane menu, the selection action bar, the drag ghost and the empty-canvas hints.
 */
import type { CSSProperties } from 'react'
import { UI } from '../ui/app/theme'

export const canvasStyles: Record<string, CSSProperties> = {
  newStepBtn: {
    background: UI.panel,
    color: UI.text,
    border: 'none',
    borderRadius: 18,
    padding: '9px 19px',
    fontSize: 13,
    fontWeight: 600,
    cursor: 'pointer',
    outline: 'none',
    boxShadow: '0 2px 10px rgba(0,0,0,0.35)'
  },
  // Floating, like "+ New step", but a rounded square with a lighter shadow — it navigates away
  // rather than acting on the canvas, so it sits back a little.
  resultsLink: {
    background: UI.panel,
    color: UI.text,
    border: `1px solid ${UI.border}`,
    borderRadius: 8,
    padding: '8px 16px',
    fontSize: 13,
    fontWeight: 600,
    cursor: 'pointer',
    outline: 'none',
    boxShadow: '0 1px 4px rgba(0,0,0,0.15)'
  },
  // "Cancel" state while placing — red to read as a stop/abort action.
  newStepBtnActive: {
    background: '#e15759',
    color: '#fff',
    borderColor: '#e15759'
  },
  paneMenu: {
    position: 'fixed',
    zIndex: 60,
    minWidth: 180,
    background: UI.panel,
    border: `1px solid ${UI.border}`,
    borderRadius: 8,
    boxShadow: '0 8px 30px rgba(0,0,0,0.4)',
    padding: 4
  },
  menuKey: { marginLeft: 16, color: UI.textMuted, fontSize: 12 },
  actBar: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    background: UI.panel,
    border: `1px solid ${UI.border}`,
    borderRadius: 10,
    padding: '6px 8px',
    boxShadow: '0 6px 22px rgba(0,0,0,0.45)'
  },
  actCount: {
    fontSize: 11,
    fontWeight: 700,
    color: UI.textMuted,
    padding: '0 6px',
    // "5 selected" on one line, never squeezed by the buttons beside it
    whiteSpace: 'nowrap',
    flex: '0 0 auto'
  },
  actBtn: {
    whiteSpace: 'nowrap',
    background: UI.panelAlt,
    color: UI.text,
    border: `1px solid ${UI.border}`,
    borderRadius: 6,
    padding: '5px 10px',
    fontSize: 11,
    fontWeight: 700
  },
  // Just done: the accent, with its tick.
  actBtnDone: {
    color: UI.accent,
    borderColor: `color-mix(in srgb, ${UI.accent} 60%, transparent)`,
    background: `color-mix(in srgb, ${UI.accent} 14%, ${UI.panelAlt})`
  },
  // The theme's error red, so Delete reads in light mode too (a fixed pale pink vanished there).
  actBtnDanger: { color: UI.err, borderColor: `color-mix(in srgb, ${UI.err} 55%, transparent)` },
  ghost: {
    position: 'fixed',
    transform: 'translate(-50%, -50%)',
    pointerEvents: 'none',
    zIndex: 30,
    minWidth: 130,
    textAlign: 'center',
    background: UI.panelRaised,
    color: UI.textMuted,
    border: `1px dashed ${UI.accent}`,
    borderRadius: 8,
    padding: '10px 14px',
    fontSize: 12,
    fontWeight: 600,
    opacity: 0.9
  },
  canvasArea: {
    display: 'flex',
    flex: 1,
    minHeight: 0,
    borderTop: `1px solid ${UI.border}`
  },
  // The flow layout's page area: the two pages overlap here, each sliding in or out (FlowViews).
  viewStage: { position: 'relative', flex: 1, minHeight: 0, overflow: 'hidden' },
  viewPage: { position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column' },
  // Results dashboard fill.
  resultsArea: {
    display: 'flex',
    flexDirection: 'column',
    flex: 1,
    minHeight: 0,
    borderTop: `1px solid ${UI.border}`
  },
  canvas: { flex: 1, minWidth: 0, minHeight: 0 },
  // Centred empty-canvas prompt. The wrapper ignores pointer events (so the pane stays clickable);
  // only the button re-enables them.
  // Empty-workflow hint: anchored bottom-centre, just above the "+ New step" button, so its ↓ arrow
  // points down to it.
  stepHint: {
    position: 'absolute',
    bottom: 58,
    left: '50%',
    transform: 'translateX(-50%)',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 6,
    textAlign: 'center',
    maxWidth: 300,
    pointerEvents: 'none',
    zIndex: 5
  },
  stepHintArrow: { fontSize: 20, lineHeight: 1, color: UI.accent, fontWeight: 700 },
  // Data-folder hint: in-canvas (like the empty-workflow guide) but anchored top-left so its ↑
  // arrow points up toward the folder selector in the top bar, rather than sitting centred.
  // Box centred on the chip's centre x (left = that x, translateX(-50%)), content centred like the
  // new-step guide, so the ↑ arrow and text sit under the middle of the folder selector.
  folderHint: {
    position: 'absolute',
    top: 14,
    transform: 'translateX(-50%)',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 8,
    textAlign: 'center',
    width: 240,
    pointerEvents: 'none',
    zIndex: 5
  },
  folderHintArrow: { fontSize: 20, lineHeight: 1, color: UI.accent, fontWeight: 700 },
  emptyTitle: { fontSize: 15, fontWeight: 700, color: UI.text },
  emptyText: { fontSize: 12, color: UI.textMuted, maxWidth: 260, lineHeight: 1.5 },
  emptyBtn: {
    marginTop: 4,
    pointerEvents: 'auto',
    background: UI.accent,
    color: UI.accentText,
    border: `1px solid ${UI.accent}`,
    borderRadius: 6,
    padding: '7px 14px',
    fontSize: 12,
    fontWeight: 600,
    cursor: 'pointer'
  }
}
