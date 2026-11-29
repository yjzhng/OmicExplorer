/** The interactive import window's frame and what every step shares: the overlay, header,
 *  roadmap stepper, body, footer and its buttons, and the plain rows, labels, hints and chips. */
import type { CSSProperties } from 'react'
import { UI } from '../../../../ui/app/theme'

export const frameStyles: Record<string, CSSProperties> = {
  overlay: {
    position: 'fixed',
    inset: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 60
  },
  scrim: { position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.45)' },
  modal: {
    position: 'relative',
    width: 1040,
    maxWidth: '94vw',
    // One size for every step (the step's own content scrolls inside), so it doesn't jump.
    height: '88vh',
    display: 'flex',
    flexDirection: 'column',
    background: UI.panel,
    border: `1px solid ${UI.border}`,
    borderRadius: 10,
    boxShadow: '0 20px 60px rgba(0,0,0,0.5)',
    zIndex: 1,
    overflow: 'hidden'
  },
  head: {
    padding: '10px 12px 10px 16px',
    fontWeight: 700,
    fontSize: 14,
    color: UI.text,
    borderBottom: `1px solid ${UI.border}`,
    background: UI.panelAlt,
    display: 'flex',
    alignItems: 'center',
    gap: 10
  },
  // Roadmap stepper bar under the header: numbered stage pills + labels, joined by connectors.
  roadmap: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: 6,
    padding: '12px 20px',
    background: UI.panelAlt,
    borderBottom: `1px solid ${UI.border}`
  },
  roadStep: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 5,
    flex: '0 0 auto'
  },
  roadDot: {
    width: 26,
    height: 26,
    borderRadius: '50%',
    border: '2px solid',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: 12,
    fontWeight: 700,
    lineHeight: 1
  },
  roadLabel: { fontSize: 11, letterSpacing: 0.2, whiteSpace: 'nowrap' },
  // Connector between two stage pills — vertically centred on the 26px dot row.
  roadLine: { flex: 1, height: 2, marginTop: 13, borderRadius: 1, minWidth: 16 },
  closeBtn: {
    flex: '0 0 auto',
    width: 26,
    height: 26,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: 'transparent',
    color: UI.textMuted,
    border: 'none',
    borderRadius: 5,
    fontSize: 14,
    cursor: 'pointer'
  },
  body: {
    padding: 16,
    display: 'flex',
    flexDirection: 'column',
    gap: 12,
    overflow: 'auto',
    // A step swiping in never scrolls it sideways (each step's wide tables scroll in their own box).
    overflowX: 'hidden',
    flex: 1,
    minHeight: 0
  },
  // One step's content, filling the body (laid out as the body was before it was wrapped).
  stepPane: { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 12 },
  foot: {
    padding: '12px 16px',
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    borderTop: `1px solid ${UI.border}`,
    background: UI.panelAlt
  },
  row: { display: 'flex', alignItems: 'center', gap: 8 },
  label: { fontSize: 11, color: UI.textMuted, width: 54, flex: '0 0 54px' },
  select: {
    flex: 1,
    minWidth: 0,
    background: UI.panelAlt,
    color: UI.text,
    border: `1px solid ${UI.border}`,
    borderRadius: 5,
    padding: '5px 8px',
    fontSize: 12
  },
  hint: { color: UI.textMuted, fontSize: 12, lineHeight: 1.45 },
  chips: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  chipsLabel: { fontSize: 12, fontWeight: 600, color: UI.textMuted, marginRight: 2 },

  chip: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    border: `1px solid ${UI.border}`,
    borderRadius: 12,
    padding: '4px 12px',
    fontSize: 12,
    fontWeight: 600,
    cursor: 'pointer'
  },
  chipDot: { width: 9, height: 9, borderRadius: '50%', flex: '0 0 auto' },
  // Reason the Next button is disabled, shown just to its left.
  nextBlock: {
    fontSize: 11,
    color: UI.warn,
    alignSelf: 'center',
    textAlign: 'right',
    maxWidth: 320
  },
  confirm: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    fontSize: 12,
    color: UI.text,
    cursor: 'pointer'
  },
  // The Columns step's "Set column type" label, left of the type chips.
  paintLabel: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    fontSize: 12,
    color: UI.textMuted,
    marginRight: 2
  },
  btn: {
    background: UI.panelAlt,
    color: UI.text,
    border: `1px solid ${UI.border}`,
    borderRadius: 5,
    padding: '6px 12px',
    fontSize: 12,
    cursor: 'pointer'
  },
  btnPrimary: {
    background: UI.accent,
    color: UI.accentText,
    border: `1px solid ${UI.accent}`,
    borderRadius: 5,
    padding: '6px 12px',
    fontSize: 12,
    fontWeight: 600,
    cursor: 'pointer'
  }
}
