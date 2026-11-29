/**
 * The home page's styles: the brand column (logo, version, links, citation, guides) and the
 * recent-projects card with its rows, version tags and row menu.
 */
import type { CSSProperties } from 'react'
import { UI } from '../ui/app/theme'
import { ROW_MENU_W } from './shared'

export const homeStyles: Record<string, CSSProperties> = {
  home: {
    flex: 1,
    minHeight: 0,
    // Fallback only: the recent-projects card takes the overflow unless the window is shorter than the
    // header plus its minimum height.
    overflow: 'auto',
    display: 'flex',
    justifyContent: 'center',
    background: UI.bg
  },
  // Two columns: the app on the left, projects on the right. A narrow window wraps the right one
  // below (the page then scrolls as a whole — see `home`).
  homeInner: {
    width: 'min(1040px, 94vw)',
    padding: '64px 0 40px',
    boxSizing: 'border-box',
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'stretch',
    columnGap: 56,
    rowGap: 32
  },
  homeLeft: { flex: '0 1 380px', minWidth: 0, display: 'flex', flexDirection: 'column' },
  homeRight: {
    // wide enough for the four project buttons on one line before the columns stack
    flex: '1 1 520px',
    minWidth: 0,
    minHeight: 0,
    display: 'flex',
    flexDirection: 'column'
  },
  citeCard: { padding: '12px 14px' },
  citeRef: {
    margin: 0,
    fontSize: 12.5,
    lineHeight: 1.5,
    color: UI.text,
    userSelect: 'text',
    overflowWrap: 'anywhere'
  },
  citeNone: { margin: 0, fontSize: 12.5, color: UI.textMuted },
  citeFoot: { display: 'flex', alignItems: 'center', gap: 10, marginTop: 10 },
  citeCopy: { marginLeft: 'auto', flex: '0 0 auto', background: 'transparent', cursor: 'pointer' },
  citeDoi: {
    flex: 1,
    minWidth: 0,
    fontSize: 12,
    color: UI.textMuted,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap'
  },
  // As the app's other links (About → releases): accent, underlined.
  citeDoiLink: { color: UI.accent, textDecoration: 'underline', cursor: 'pointer' },
  // The logo spans the three text rows (title, version, links): their pinned heights sum to 100px
  // (36 + 6 + 22 + 10 + 26), so keep the logo size in step if any of them change.
  homeBrand: { display: 'flex', alignItems: 'center', gap: 20 },
  homeLogo: { width: 100, height: 100, flex: 'none', userSelect: 'none' },
  homeTitle: { fontSize: 30, lineHeight: '36px', fontWeight: 800, margin: 0 },
  homeVersion: {
    color: UI.textMuted,
    fontSize: 16,
    fontWeight: 500,
    marginTop: 6,
    height: 22,
    display: 'flex',
    alignItems: 'center',
    gap: 8
  },
  homeLinks: { display: 'flex', gap: 8, marginTop: 10 },
  homeLink: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    color: UI.textMuted,
    border: `1px solid ${UI.border}`,
    borderRadius: 6,
    padding: '4px 10px',
    fontSize: 12,
    lineHeight: '16px',
    fontWeight: 500,
    textDecoration: 'none'
  },
  /** the tag as a button (it starts the in-app update) */
  homeUpdateButton: { border: 'none', cursor: 'pointer', fontFamily: 'inherit' },
  homeUpdateTag: {
    fontSize: 12,
    fontWeight: 600,
    color: '#fff',
    background: '#3b82f6',
    borderRadius: 999,
    padding: '2px 8px',
    textDecoration: 'none'
  },
  homeSub: { color: UI.textMuted, fontSize: 14, margin: '6px 0 20px' },
  homeActions: { display: 'flex', gap: 8, marginBottom: 12 },
  /** the four project buttons share one line: they shrink together rather than wrap, and a label
   *  that still can't fit (a very narrow window) is cut short rather than broken over two lines */
  homeAction: {
    flex: '1 1 auto',
    minWidth: 0,
    padding: '10px 12px',
    fontSize: 13,
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis'
  },
  homePrimary: {
    background: UI.accent,
    color: UI.accentText,
    border: 'none',
    borderRadius: 8,
    padding: '11px 20px',
    fontSize: 14,
    fontWeight: 600,
    cursor: 'pointer'
  },
  // Getting started: Tutorial / Documentation / Publication side by side, each its own width
  // (wrapping onto a second line in a narrow column).
  homeGuides: { display: 'flex', flexWrap: 'wrap', gap: 8 },
  homeGuideBtn: {
    flex: '0 0 auto',
    padding: '7px 14px',
    fontSize: 12.5,
    whiteSpace: 'nowrap',
    borderRadius: 7,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5
  },
  homeGuideOff: { opacity: 0.45, cursor: 'not-allowed' },
  homeSecondary: {
    background: 'transparent',
    color: UI.text,
    border: `1px solid ${UI.border}`,
    borderRadius: 8,
    padding: '11px 20px',
    fontSize: 14,
    fontWeight: 600,
    cursor: 'pointer'
  },
  recentHead: {
    fontSize: 11,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    color: UI.textMuted,
    fontWeight: 700,
    marginTop: 24,
    marginBottom: 10
  },
  recentEmpty: { color: UI.textMuted, fontSize: 13, padding: '12px 14px' },
  openError: {
    marginTop: 12,
    padding: '8px 12px',
    borderRadius: 6,
    border: `1px solid ${UI.err}`,
    background: 'rgba(225,87,89,0.12)',
    color: UI.text,
    fontSize: 12
  },
  homeCard: {
    flex: 'none',
    background: UI.panel,
    border: `1px solid ${UI.border}`,
    borderRadius: 10,
    // The two axes apart, not the `overflow` shorthand: recentScroll swaps in overflowY, and React
    // can't add / remove a longhand over a shorthand cleanly.
    overflowX: 'hidden',
    overflowY: 'hidden'
  },
  // Sized to its rows, shrinking (and scrolling) only when the window is too short to show them all.
  // Short lists (≤ 2 rows) are already under the 120px floor, so they just keep their natural height.
  recentScroll: { flex: '0 1 auto', minHeight: 120, overflowY: 'auto' },
  recentRow: { display: 'flex', alignItems: 'stretch', gap: 4 },
  recentDivider: { borderTop: `1px solid ${UI.border}` },
  recentItem: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: 2,
    background: 'transparent',
    border: 'none',
    borderRadius: 0,
    padding: '10px 14px',
    cursor: 'pointer',
    textAlign: 'left',
    overflow: 'hidden'
  },
  recentForget: {
    flex: '0 0 auto',
    background: 'transparent',
    border: 'none',
    color: UI.textMuted,
    cursor: 'pointer',
    padding: '0 12px',
    fontSize: 13
  },
  // A project row's hamburger (ProjectRowMenu), and its menu — the project menu's look, floated
  // over the page (the recent list scrolls, so it would clip a menu inside it).
  recentMenuBtn: {
    alignSelf: 'center',
    flex: '0 0 auto',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: 28,
    height: 28,
    marginRight: 8,
    background: 'transparent',
    border: 'none',
    borderRadius: 6,
    color: UI.textMuted,
    cursor: 'pointer'
  },
  recentMenuBtnOpen: { background: UI.panelAlt, color: UI.text },
  rowMenu: {
    position: 'fixed',
    width: ROW_MENU_W,
    boxSizing: 'border-box',
    // background and border colour set per theme at render (see ProjectRowMenu)
    border: '1px solid',
    borderRadius: 8,
    boxShadow: '0 8px 30px rgba(0,0,0,0.4)',
    zIndex: 50,
    overflowY: 'auto',
    padding: 4
  },
  recentName: { fontSize: 14, fontWeight: 600, color: UI.text },
  recentNameLine: { display: 'inline-flex', alignItems: 'center', gap: 6 },
  // A recent project's version tag (ProjectVersionTag): colours set per standing.
  versionTag: {
    fontSize: 10.5,
    fontWeight: 600,
    padding: '0 6px',
    lineHeight: '16px',
    borderRadius: 8,
    border: '1px solid',
    fontVariantNumeric: 'tabular-nums'
  },
  fixWrap: { display: 'inline-flex', alignItems: 'center', gap: 8, flex: '0 1 auto', minWidth: 0 },
  fixNote: {
    fontSize: 11,
    maxWidth: 220,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap'
  },
  recentPath: {
    fontSize: 12,
    color: UI.textMuted,
    maxWidth: '100%',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap'
  }
}
