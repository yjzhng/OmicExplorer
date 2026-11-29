/** The results dashboard's styles (ResultsView and its tab row, overflow menu, tab cue): the
 *  view and its panes, the header's tab and controls rows, the tab chips, their drop marker and
 *  rename field, and the overflow menu's list. */
import type { CSSProperties } from 'react'
import { UI } from '../ui/app/theme'

export const styles: Record<string, CSSProperties> = {
  view: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, background: UI.bg },
  panes: { flex: 1, minHeight: 0, position: 'relative' },
  pane: { position: 'absolute', inset: 0, overflow: 'auto', padding: '8px 10px 40px' },
  paneHidden: { display: 'none' },
  // The results header: analysis tabs on top (scrolling horizontally on overflow), then a
  // controls row — condition switchers left, gene selector + Edit-layout right.
  header: {
    display: 'flex',
    flexDirection: 'column',
    flex: '0 0 auto',
    borderBottom: `1px solid ${UI.border}`
  },
  // The tab row: the way back to the workflow, then the analysis tabs, which fill the rest of the
  // row and scroll horizontally on overflow.
  tabRow: {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    padding: '6px 14px 2px'
  },
  // The data switcher's label — FacetContextBar's facetLabel, so it reads like the condition
  // switchers' labels. Its gap to the tabs matches theirs (7px) via a negative trim of the row gap.
  tabLabel: {
    fontSize: 10,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    color: UI.textMuted,
    flex: '0 0 auto',
    marginRight: -3
  },
  // A rounded square like the canvas's "Results →", sized to the tabs beside it.
  backBtn: {
    flex: '0 0 auto',
    // Extra space after it: it leaves the dashboard, the rest of the row works within it.
    marginRight: 14,
    background: UI.panel,
    color: UI.text,
    border: `1px solid ${UI.border}`,
    borderRadius: 8,
    padding: '5px 12px',
    fontSize: 12,
    fontWeight: 600,
    cursor: 'pointer',
    whiteSpace: 'nowrap'
  },
  // The controls row's last item, at its right end: back to the default tile layout.
  resetBtn: {
    flex: '0 0 auto',
    marginLeft: 'auto',
    background: 'transparent',
    color: UI.textMuted,
    border: `1px solid ${UI.border}`,
    borderRadius: 6,
    padding: '3px 10px',
    fontSize: 11,
    cursor: 'pointer',
    whiteSpace: 'nowrap'
  },
  resetBtnOff: { opacity: 0.45, cursor: 'default' },
  // Controls row under the tabs: the condition switchers.
  controlRow: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: 12,
    padding: '2px 14px 8px',
    minWidth: 0
  },

  tabs: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    minWidth: 0,
    overflowX: 'auto',
    // Room under the tabs for the slim scrollbar (.oe-tabscroll in app.css), so it never touches
    // them — matched above, so the tabs stay centred on the button and label beside them (the
    // scrollbar itself, when there is one, adds 4px more below). The row's own padding gives
    // these 4px back.
    padding: '4px 0'
  },
  // Live insertion marker shown between tabs while dragging one — a thin accent bar. It must not
  // intercept drag events (else the underlying tab's dragOver stops firing), hence pointerEvents.
  dropMark: {
    flex: '0 0 auto',
    alignSelf: 'stretch',
    width: 3,
    minHeight: 22,
    margin: '0 -3px',
    borderRadius: 2,
    background: UI.accent,
    pointerEvents: 'none'
  },
  tab: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 7,
    whiteSpace: 'nowrap',
    // Never shrink: a long row overflows into the scroller rather than squeezing every tab to a
    // sliver. Long names ellipsize at the max width (tabName) — on the name, not the chip, which
    // mustn't clip: its cue's layer reaches over its border.
    flex: '0 0 auto',
    maxWidth: 260,
    background: 'transparent',
    color: UI.textMuted,
    border: `1px solid ${UI.border}`,
    borderRadius: 16,
    padding: '5px 14px',
    fontSize: 12,
    fontWeight: 600,
    cursor: 'pointer',
    // (the cue's layer sits inside it, between its fill and border and its text)
    position: 'relative',
    isolation: 'isolate'
  },
  tabName: { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' },
  // the cue's layer: the chip's own shape, over its fill and border (1px), under its text
  tabCue: {
    position: 'absolute',
    inset: -1,
    borderRadius: 'inherit',
    pointerEvents: 'none',
    zIndex: -1,
    // at rest unseen; the cue fades it in (app.css oe-cue)
    opacity: 0
  },
  // The whole `border`, not just its colour: React clears a longhand (borderColor) set over the
  // shorthand when the style drops it, which left the last active tab with a dark outline.
  // A click on the open tab renames it, so it shows the text cursor like the app's other names.
  tabActive: {
    color: UI.accentText,
    background: UI.accent,
    border: `1px solid ${UI.accent}`,
    cursor: 'text'
  },
  tabCount: { fontSize: 10, opacity: 0.7 },

  // The overflow menu (TabMenu): its button at the tab row's right end, sized like a tab, and the
  // list it opens below, right-aligned to it.
  // Shown only while the tabs overflow, so the tabs' scrollbar strip (4px, .oe-tabscroll) sits under
  // them: the same strip under the button keeps it level with them.
  menuBox: { position: 'relative', flex: '0 0 auto', paddingBottom: 4 },
  menuBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 5,
    background: 'transparent',
    color: UI.textMuted,
    border: `1px solid ${UI.border}`,
    borderRadius: 16,
    padding: '5px 10px',
    fontSize: 12,
    fontWeight: 600,
    cursor: 'pointer'
  },
  menuBtnOpen: { color: UI.text, background: UI.panelAlt },
  menu: {
    position: 'absolute',
    top: 'calc(100% + 2px)',
    right: 0,
    zIndex: 50,
    minWidth: 220,
    maxWidth: 360,
    maxHeight: '60vh',
    overflowY: 'auto',
    padding: 4,
    background: UI.panelRaised,
    border: `1px solid ${UI.border}`,
    borderRadius: 8,
    boxShadow: '0 8px 30px rgba(0,0,0,0.3)'
  },
  menuItem: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '6px 10px 6px 6px',
    borderRadius: 6,
    fontSize: 12,
    fontWeight: 600,
    color: UI.text,
    cursor: 'pointer'
  },
  // The open tab, as the row shows it.
  menuItemActive: { background: UI.accent, color: UI.accentText },
  menuGrip: { fontSize: 10, letterSpacing: -2, opacity: 0.45, cursor: 'grab' },
  menuTitle: {
    flex: 1,
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap'
  },
  // Where a dragged row would land: a thin accent bar between rows.
  menuDropMark: {
    height: 3,
    margin: '-2px 4px',
    borderRadius: 2,
    background: UI.accent,
    pointerEvents: 'none'
  },
  // The open tab while it's being renamed: the tab itself, as a text field.
  // The open tab while it's being renamed: the same chip, its colours flipped (the accent becomes
  // the text and outline, the accent's text colour the fill), so it reads as being edited.
  tabInput: {
    outline: 'none',
    cursor: 'text',
    boxSizing: 'border-box',
    fontFamily: 'inherit',
    background: UI.accentText,
    color: UI.accent,
    border: `1px solid ${UI.accent}`
  },
  empty: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flex: 1,
    color: UI.textMuted,
    fontSize: 13,
    textAlign: 'center',
    padding: 24
  }
}
