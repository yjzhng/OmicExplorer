/**
 * The top bar's styles: the header and its chips (data folder, layout switch, project), the
 * project / folder / save-as menus, the nav buttons and the click-away scrim.
 */
import type { CSSProperties } from 'react'
import { UI } from '../ui/app/theme'

export const topBarStyles: Record<string, CSSProperties> = {
  root: {
    display: 'flex',
    flexDirection: 'column',
    height: '100vh',
    overflow: 'hidden',
    background: UI.bg,
    color: UI.text,
    fontFamily: 'system-ui, sans-serif'
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    gap: 12,
    padding: '10px 16px',
    borderBottom: `1px solid ${UI.border}`,
    flex: '0 0 auto',
    position: 'sticky',
    top: 0,
    background: UI.bg,
    zIndex: 20
  },
  title: { fontSize: 16, fontWeight: 700 },
  chipIcon: {
    display: 'inline-flex',
    alignItems: 'center',
    fontSize: 13,
    opacity: 0.85,
    flex: '0 0 auto'
  },
  navSpacer: { flex: 1 },

  // Vertical divider between the workflow-action buttons and the general buttons.
  navSep: { width: 1, height: 20, background: UI.border, alignSelf: 'center', flex: '0 0 auto' },
  chipGroup: {
    display: 'inline-flex',
    alignItems: 'stretch',
    border: `1px solid ${UI.border}`,
    borderRadius: 6,
    background: UI.panel
  },
  ctrlChip: {
    display: 'inline-flex',
    alignItems: 'stretch',
    border: `1px solid ${UI.border}`,
    borderRadius: 6,
    background: UI.panel
  },
  ctrlBtn: {
    background: 'transparent',
    color: UI.text,
    border: 'none',
    padding: '4px 9px',
    fontSize: 14,
    lineHeight: 1,
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center'
  },
  // Faint, thin separator inset from the chip's top/bottom borders (margin keeps it
  // from touching them).
  // The layout switch's icon: one text line tall, with the side padding for a word cut back.
  // Option = 2×12 padding − 2×4 margin + 14 icon = 30 wide, by 6 padding + 15.6 line ≈ 22 tall.
  layoutIconBox: { display: 'flex', alignItems: 'center', height: '1.2em', margin: '0 -4px' },
  chipDivider: {
    width: 1,
    alignSelf: 'stretch',
    margin: '5px 0',
    background: 'rgba(128,128,128,0.22)'
  },
  chipSegWarn: { color: UI.warn },

  chipSeg: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    background: 'transparent',
    color: UI.textMuted,
    border: 'none',
    // Match the project chip's vertical rhythm (5px pad, 13px text) so heights line up.
    padding: '5px 11px',
    fontSize: 13,
    cursor: 'pointer',
    maxWidth: 200,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    lineHeight: 1.2
  },
  folderMenu: {
    position: 'absolute',
    top: '100%',
    left: 0,
    marginTop: 6,
    minWidth: 260,
    maxWidth: 360,
    background: UI.panel,
    border: `1px solid ${UI.border}`,
    borderRadius: 8,
    boxShadow: '0 8px 30px rgba(0,0,0,0.4)',
    zIndex: 50,
    overflow: 'hidden',
    padding: 4
  },
  folderRow: { display: 'flex', alignItems: 'stretch', borderRadius: 6 },
  folderPick: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: 2,
    background: 'transparent',
    border: 'none',
    color: UI.text,
    padding: '7px 10px',
    cursor: 'pointer',
    overflow: 'hidden'
  },
  folderName: { fontSize: 13, fontWeight: 600 },
  folderPath: {
    fontSize: 11,
    color: UI.textMuted,
    maxWidth: 300,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap'
  },
  rowIconBtn: {
    background: 'transparent',
    border: 'none',
    color: UI.textMuted,
    cursor: 'pointer',
    padding: '0 7px',
    display: 'inline-flex',
    alignItems: 'center',
    flex: '0 0 auto'
  },
  pathWarn: { color: UI.warn },
  renameInput: {
    flex: 1,
    background: UI.panelAlt,
    color: UI.text,
    border: `1px solid ${UI.accent}`,
    borderRadius: 6,
    padding: '6px 8px',
    fontSize: 13,
    margin: '2px 4px'
  },
  folderAdd: {
    width: '100%',
    textAlign: 'left',
    background: 'transparent',
    border: 'none',
    borderTop: `1px solid ${UI.border}`,
    color: UI.text,
    padding: '9px 10px',
    marginTop: 4,
    fontSize: 13,
    cursor: 'pointer'
  },
  saveError: {
    position: 'absolute',
    top: 'calc(100% + 6px)',
    right: 0,
    width: 320,
    zIndex: 60,
    cursor: 'pointer',
    background: UI.panel,
    borderRadius: 6,
    boxShadow: '0 6px 20px rgba(0,0,0,0.25)'
  },
  projectChip: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 7,
    background: UI.panel,
    color: UI.text,
    border: `1px solid ${UI.border}`,
    borderRadius: 6,
    padding: '5px 12px',
    fontSize: 13,
    fontWeight: 600,
    cursor: 'pointer',
    maxWidth: 240
  },
  projectChipName: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  statusDot: { width: 8, height: 8, borderRadius: '50%', flex: '0 0 auto' },
  savingIcon: { display: 'inline-flex', flex: '0 0 auto', color: UI.textMuted },
  saveAsMenu: {
    position: 'absolute',
    top: '100%',
    left: 0,
    marginTop: 6,
    minWidth: 180,
    whiteSpace: 'nowrap',
    maxHeight: '80vh',
    overflowY: 'auto',
    background: UI.panel,
    border: `1px solid ${UI.border}`,
    borderRadius: 8,
    boxShadow: '0 8px 30px rgba(0,0,0,0.4)',
    zIndex: 50,
    padding: 4
  },
  projectMenu: {
    position: 'absolute',
    top: '100%',
    left: 0,
    marginTop: 6,
    minWidth: 280,
    maxWidth: 380,
    background: UI.panel,
    border: `1px solid ${UI.border}`,
    borderRadius: 8,
    boxShadow: '0 8px 30px rgba(0,0,0,0.4)',
    zIndex: 50,
    overflow: 'hidden',
    padding: 4
  },
  menuHead: {
    fontSize: 10,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    color: UI.textMuted,
    fontWeight: 700,
    padding: '8px 10px 4px'
  },
  menuEmpty: { color: UI.textMuted, fontSize: 12, padding: '2px 10px 8px' },
  menuRow: {
    width: '100%',
    display: 'flex',
    alignItems: 'stretch',
    borderRadius: 6
  },
  menuRowOpen: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: 2,
    background: 'transparent',
    border: 'none',
    color: UI.text,
    padding: '7px 10px',
    cursor: 'pointer',
    textAlign: 'left',
    overflow: 'hidden'
  },
  menuName: { fontSize: 13, fontWeight: 600 },
  menuPath: {
    fontSize: 11,
    color: UI.textMuted,
    maxWidth: 340,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap'
  },
  menuDivider: { height: 1, background: UI.border, margin: '4px 0' },
  menuAction: {
    width: '100%',
    textAlign: 'left',
    background: 'transparent',
    border: 'none',
    color: UI.text,
    padding: '9px 10px',
    fontSize: 13,
    cursor: 'pointer',
    borderRadius: 6
  },
  projectName: {
    fontSize: 13,
    fontWeight: 600,
    color: UI.text,
    maxWidth: 180,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap'
  },
  saveAsWrap: { position: 'relative', display: 'inline-flex', lineHeight: 0 },
  // Pencil badge at the floppy's bottom-right corner. No box — the pencil SVG knocks out
  // only its own silhouette (see IconPencil), so the disk shows right up to the pencil.
  pencilBadge: {
    position: 'absolute',
    right: -3,
    bottom: -2,
    display: 'inline-flex',
    lineHeight: 0
  },
  navBtn: {
    background: 'transparent',
    color: UI.text,
    border: `1px solid ${UI.border}`,
    borderRadius: 6,
    width: 30,
    height: 30,
    fontSize: 14,
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center'
  },
  scrim: { position: 'fixed', inset: 0, zIndex: 40 },
  // Blue notification dot on the settings gear when an update is available.
  navDot: {
    position: 'absolute',
    top: -1,
    right: -1,
    width: 8,
    height: 8,
    borderRadius: '50%',
    background: '#3b82f6',
    border: `2px solid ${UI.panel}`
  }
}
