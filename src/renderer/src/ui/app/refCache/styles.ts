/** Settings › Database's styles: the bar and status line, buttons, tables, the browser and the
 *  delete confirm. */
import type { CSSProperties } from 'react'
import { UI } from '../theme'

export const styles: Record<string, CSSProperties> = {
  hint: { marginTop: 8, fontSize: 11, color: UI.textMuted },
  muted: { fontSize: 12, color: UI.textMuted },
  tag: { fontSize: 11 },
  status: { fontSize: 12, margin: '-8px 0 14px', color: UI.text },
  dotted: { display: 'inline-flex', alignItems: 'center', gap: 7 },
  stack: { display: 'inline-grid' },
  stacked: { gridArea: '1 / 1', textAlign: 'center' },
  bar: { display: 'flex', alignItems: 'center', gap: 8, margin: '0 0 18px' },
  btn: {
    padding: '4px 10px',
    fontSize: 12,
    borderRadius: 6,
    border: `1px solid ${UI.border}`,
    background: UI.panelAlt,
    color: UI.text,
    cursor: 'pointer',
    whiteSpace: 'nowrap'
  },
  small: {
    padding: '2px 9px',
    marginLeft: 6,
    fontSize: 11,
    fontWeight: 600,
    lineHeight: 1.5,
    borderRadius: 6,
    border: `1px solid ${UI.border}`,
    background: UI.panelAlt,
    color: UI.text,
    cursor: 'pointer',
    whiteSpace: 'nowrap'
  },
  disabled: { opacity: 0.45, cursor: 'default' },
  danger: { color: '#fff', background: UI.err, borderColor: UI.err },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: 12, color: UI.text },
  colHead: {
    textAlign: 'left',
    fontSize: 11,
    fontWeight: 600,
    color: UI.textMuted,
    padding: '4px 8px',
    borderBottom: `1px solid ${UI.border}`
  },
  rowHead: {
    textAlign: 'left',
    fontWeight: 600,
    color: UI.textMuted,
    padding: '4px 8px',
    width: 130,
    verticalAlign: 'top',
    borderBottom: `1px solid ${UI.border}`
  },
  td: { padding: '5px 8px', verticalAlign: 'middle', borderBottom: `1px solid ${UI.border}` },
  actions: {
    padding: '5px 8px',
    verticalAlign: 'middle',
    borderBottom: `1px solid ${UI.border}`,
    textAlign: 'right',
    whiteSpace: 'nowrap'
  },
  num: { textAlign: 'right', fontVariantNumeric: 'tabular-nums' },
  clip: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  wrap: { whiteSpace: 'normal', wordBreak: 'break-word', lineHeight: 1.45 },
  browseBar: { display: 'flex', alignItems: 'center', gap: 12, margin: '2px 0 8px' },
  check: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 5,
    fontSize: 12,
    color: UI.text,
    cursor: 'pointer'
  },
  browseRow: { cursor: 'pointer' },
  // its own height, rather than the whole page's: up to about 15 rows
  browseBox: { flex: 'none', maxHeight: 'min(420px, 55vh)' },
  pick: { display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 12 },
  // Above the Settings window (its scrim is 60, the window 61).
  confirmScrim: { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)', zIndex: 70 },
  confirm: {
    position: 'fixed',
    top: '50%',
    left: '50%',
    transform: 'translate(-50%, -50%)',
    width: 380,
    maxWidth: '90vw',
    zIndex: 71,
    background: UI.panel,
    color: UI.text,
    border: `1px solid ${UI.border}`,
    borderRadius: 10,
    padding: '18px 20px 16px',
    boxShadow: '0 12px 40px rgba(0,0,0,0.35)'
  },
  confirmTitle: { fontSize: 14, fontWeight: 700, marginBottom: 8 },
  confirmText: { fontSize: 12, color: UI.textMuted, lineHeight: 1.5 },
  confirmButtons: { display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 18 }
}
