/** The comparison window's style table: the shared selector styles plus its own shell (modal,
 *  header, preview, footer). */
import type { CSSProperties } from 'react'
import { UI } from '../../../ui/app/theme'
import { selectorStyles } from '../../../graph/dialogs/selectorParts'

export const styles: Record<string, CSSProperties> = {
  ...selectorStyles,
  scrim: { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 70 },
  modal: {
    // Centred by auto margins, not translate(−50%): a translate lands on a half pixel whenever the
    // window's size is odd, and Chromium then renders its scrolled text (the preview tables)
    // blurry.
    position: 'fixed',
    inset: 0,
    margin: 'auto',
    height: 'fit-content',
    width: 640,
    maxWidth: '94vw',
    maxHeight: '88vh',
    display: 'flex',
    flexDirection: 'column',
    background: UI.panel,
    border: `1px solid ${UI.border}`,
    borderRadius: 10,
    boxShadow: '0 20px 60px rgba(0,0,0,0.5)',
    zIndex: 71,
    overflow: 'hidden'
  },
  head: {
    display: 'flex',
    alignItems: 'center',
    padding: '12px 16px',
    borderBottom: `1px solid ${UI.border}`,
    background: UI.panelAlt
  },
  title: { fontWeight: 700, fontSize: 14, color: UI.text },

  // The header's mode switch, pushed to the right of the title.
  modeSwitch: { marginLeft: 'auto', display: 'inline-flex' },
  close: {
    marginLeft: 12,
    background: 'transparent',
    border: 'none',
    color: UI.textMuted,
    fontSize: 14,
    cursor: 'pointer'
  },
  sidePair: { display: 'flex', alignItems: 'flex-start', gap: 10, flex: 1, minWidth: 0 },
  sideCol: { display: 'flex', flexDirection: 'column', gap: 4, flex: 1, minWidth: 0 },
  sideLabel: { fontSize: 10, textTransform: 'uppercase', letterSpacing: 0.4, color: UI.textMuted },
  vsRule: { width: 1, alignSelf: 'stretch', background: UI.border, flex: '0 0 auto' },
  // Included value of a MATCHED condition: a light-blue tint, distinct from the accent fill of a
  // compared pick, so "kept as context" doesn't read as "selected for comparison".
  // Included value before any condition is switched on: light grey (there's nothing to match yet).
  // Flat pill: border matches the fill (the theme's border colour is a near-miss of panelAlt and
  // reads as a smudged outline).
  // Included and paired in SOME of the compared contexts, but not all.

  valChipDisabled: { opacity: 0.3, cursor: 'not-allowed' },
  curveTag: { fontSize: 11, color: UI.textMuted, alignSelf: 'center' },
  previewItemNote: { fontFamily: 'inherit', color: UI.textMuted, fontWeight: 400, marginTop: 2 },
  previewItem: {
    fontSize: 12,
    color: UI.text,
    fontFamily: 'ui-monospace, monospace',
    marginBottom: 6
  },
  // Bottom fade cue: sits inside the table's border, hinting there are more rows below.
  previewMeta: { fontSize: 11, color: UI.textMuted, marginTop: 8 },
  note: { fontSize: 11, color: UI.textMuted, marginTop: 6 },
  backgroundRow: { display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, marginTop: 8 },
  foot: {
    display: 'flex',
    justifyContent: 'flex-end',
    gap: 8,
    padding: '12px 16px',
    borderTop: `1px solid ${UI.border}`,
    background: UI.panelAlt
  },
  cancel: {
    background: 'transparent',
    color: UI.text,
    border: `1px solid ${UI.border}`,
    borderRadius: 6,
    padding: '7px 16px',
    fontSize: 13,
    cursor: 'pointer'
  },
  apply: {
    background: UI.accent,
    color: UI.accentText,
    border: 'none',
    borderRadius: 6,
    padding: '7px 18px',
    fontSize: 13,
    fontWeight: 600,
    cursor: 'pointer'
  },
  applyDisabled: { opacity: 0.4, cursor: 'not-allowed' }
}
