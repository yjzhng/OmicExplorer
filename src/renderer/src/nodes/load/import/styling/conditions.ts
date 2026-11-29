/** The Conditions step's styles: the condition switches and their units, the separator box,
 *  the deck of cards, the sample-name table painted with tokens, the samplesheet mapper, the rename
 *  bar, a new condition's row and the unit chip. */
import type { CSSProperties } from 'react'
import { motion, UI } from '../../../../ui/app/theme'
import { MONO } from '../fields'

export const conditionStyles: Record<string, CSSProperties> = {
  condList: { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 8 },
  condToggle: { display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13 },
  typeChip: {
    fontSize: 10,
    fontWeight: 600,
    lineHeight: '14px',
    padding: '1px 6px',
    borderRadius: 9,
    border: `1px solid ${UI.border}`,
    color: UI.textMuted,
    whiteSpace: 'nowrap'
  },
  typeChipBtn: { background: 'transparent', cursor: 'pointer', color: UI.text },
  // The left panel's Set units section: one row per numeric condition that's on, its name then
  // its unit chip.
  unitBlock: { display: 'flex', flexDirection: 'column', gap: 6 },
  // The left column's two sections: the switches over its top 55%, Set unit the bottom 45% —
  // each scrolling on its own if it runs over.
  switchSec: {
    flex: '11 1 0',
    minHeight: 0,
    overflow: 'auto',
    display: 'flex',
    flexDirection: 'column',
    gap: 10
  },
  unitSec: { flex: '9 1 0', minHeight: 0, overflow: 'auto' },
  // A scroll box's last 28px fading out, while there's more below.
  listFadeBottom: {
    maskImage: 'linear-gradient(to bottom, #000 calc(100% - 28px), transparent)',
    WebkitMaskImage: 'linear-gradient(to bottom, #000 calc(100% - 28px), transparent)'
  },
  unitRow: { display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13 },
  unitName: { minWidth: 40 },
  // "(i) Select unit:" and its chip, close together.
  unitPick: { display: 'inline-flex', alignItems: 'center', gap: 2 },
  // A condition that takes no unit: shown for completeness, faded.
  unitRowNA: { opacity: 0.4, color: UI.textMuted },
  unitNA: { fontSize: 12, fontStyle: 'italic' },
  // "Separator [_]" at the right of the Sample names heading.
  sepLabel: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    fontSize: 12,
    color: UI.textMuted
  },
  sepSelect: { display: 'inline-flex' },
  // The custom separator's box: quote, the text, quote — styled as one text box, the quotes inside.
  // The quote marks around the separator: fainter than it, so they read as framing, not text.
  sepQuote: { opacity: 0.45 },
  sepQuoted: {
    display: 'inline-flex',
    alignItems: 'center',
    padding: '3px 6px',
    fontFamily: MONO,
    fontSize: 12,
    color: UI.textMuted,
    background: UI.panelRaised,
    border: `1px solid ${UI.border}`,
    borderRadius: 5,
    cursor: 'text'
  },
  // The text inside sepQuoted: bare, as wide as what's typed, so the quotes sit right against it.
  sepInput: {
    padding: 0,
    margin: 0,
    fontSize: 12,
    fontFamily: MONO,
    color: UI.text,
    background: 'transparent',
    border: 'none',
    outline: 'none'
  },
  // The Conditions step's deck of panels (see ConditionsStage), each scrolling on its own.
  // Clipped (with room for the cards' edge), so a card's animation never spills past the deck.
  condPanels: {
    flex: 1,
    minHeight: 0,
    position: 'relative',
    containerType: 'inline-size',
    overflow: 'clip',
    overflowClipMargin: 4
  },
  condPanel: {
    minWidth: 0,
    minHeight: 0,
    overflow: 'auto',
    display: 'flex',
    flexDirection: 'column',
    gap: 10,
    padding: '10px 12px 12px',
    border: `1px solid ${UI.border}`,
    borderRadius: 8
  },
  // The conditions card: the switches in a column of their own (scrolling in it), the map beside
  // them (its names table fills it and scrolls inside, so the column doesn't).
  condSplit: { flex: 1, minHeight: 0, display: 'flex', gap: 14 },
  condSplitLeft: {
    flex: '0 0 230px',
    minHeight: 0,
    display: 'flex',
    flexDirection: 'column',
    gap: 10,
    paddingRight: 14,
    borderRight: `1px solid ${UI.border}`
  },
  mapHead: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  sheetBtn: {
    background: UI.panelAlt,
    color: UI.text,
    border: `1px solid ${UI.border}`,
    borderRadius: 5,
    padding: '3px 10px',
    fontSize: 11,
    cursor: 'pointer',
    whiteSpace: 'nowrap'
  },
  sheetBar: { display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  sheetTh: { cursor: 'pointer', userSelect: 'none' },
  // A painted samplesheet column's bar, along its header's foot.
  sheetBar3: { position: 'absolute', left: 4, right: 4, bottom: 0, height: 3, borderRadius: 2 },
  sheetMissing: { color: UI.textMuted, fontStyle: 'italic' },
  sheetUnpin: {
    marginLeft: 6,
    background: 'transparent',
    border: 'none',
    color: UI.textMuted,
    cursor: 'pointer',
    padding: 0,
    fontSize: 12
  },
  condSplitRight: {
    flex: '1 1 0',
    minWidth: 0,
    minHeight: 0,
    overflow: 'hidden',
    display: 'flex',
    flexDirection: 'column',
    gap: 10
  },
  // A card of the deck: 90% of the width, full height, at its own fixed offset and pose (inline).
  deckCard: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: '90%',
    display: 'flex',
    borderRadius: 8,
    background: UI.panel,
    // A faint edge and a soft lift, just enough to tell the overlapping cards apart.
    boxShadow: `0 0 0 1px color-mix(in srgb, ${UI.border} 60%, transparent), 0 2px 8px rgba(0, 0, 0, 0.08)`,
    transition: `${motion('transform', 'page', 'enter')}, ${motion('background', 'page')}`
  },
  // No outline: the veil over the others is what marks the card in use.
  deckFace: {
    flex: 1,
    overflow: 'hidden',
    border: 'none',
    transition: motion('opacity, filter', 'page')
  },
  // A chevron floating over the parked card's strip (faint; see .oe-deck-next), turning to it:
  // on the first card it's the step's Next, on the second it goes back. The strip around it still picks the card as well.
  deckNextWrap: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: '10cqw',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 20,
    pointerEvents: 'none'
  },
  deckNext: {
    pointerEvents: 'auto',
    display: 'flex',
    padding: 8,
    color: UI.text,
    background: 'transparent',
    border: 'none',
    cursor: 'pointer'
  },
  // A card not in use is greyed all over: its colours drained and faded onto a grey card.
  deckFaceAway: { opacity: 0.4, filter: 'grayscale(1)' },
  deckCardAway: { background: UI.panelAlt },
  // Over a card not in use: picks it (its content beneath is inert and greyed, see deckFaceAway).
  deckPick: {
    position: 'absolute',
    inset: 0,
    padding: 0,
    background: 'transparent',
    border: 'none',
    borderRadius: 8,
    font: 'inherit',
    cursor: 'pointer'
  },
  condNum: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: 16,
    height: 16,
    marginRight: 6,
    borderRadius: 8,
    fontSize: 10,
    background: UI.border,
    color: UI.text,
    transition: motion('background, color', 'hover')
  },
  condNumOn: { background: UI.accent, color: UI.accentText },
  // A card's title: a little more room under it than a section heading gets.
  cardHead: { marginBottom: 6 },
  panelHead: {
    fontSize: 11,
    fontWeight: 700,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    color: UI.textMuted,
    flex: '0 0 auto'
  },
  // The samplesheet's rename bar (RenameBar).
  // A control strip like the dashboard's switch bars: one tinted, bordered row of labelled controls.
  renameBar: {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    padding: '6px 10px',
    background: UI.panelAlt,
    border: `1px solid ${UI.border}`,
    borderRadius: 6
  },
  // Labels as the switch bars label theirs (small caps, muted).
  renameLabel: {
    fontSize: 9,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    color: UI.textMuted,
    flex: '0 0 auto'
  },
  renameArrow: { fontSize: 12, color: UI.textMuted },
  // A fixed-width slot for the app's Select (which fills its container).
  // A condition option: its colour dot, then its name.
  renameFieldOpt: { display: 'inline-flex', alignItems: 'center', gap: 6 },
  // Width set per select, to fit its longest option (selectWidthFor).
  renameSelect: { display: 'inline-flex', flex: '0 0 auto' },
  renameInput: {
    width: 140,
    background: UI.panel,
    color: UI.text,
    border: `1px solid ${UI.border}`,
    borderRadius: 5,
    padding: '4px 8px',
    fontSize: 12
  },
  renameBtn: { padding: '4px 12px' },
  renameEnd: { display: 'inline-flex', alignItems: 'center', gap: 8, marginLeft: 'auto' },
  renameCount: { fontSize: 11, color: UI.textMuted, fontVariantNumeric: 'tabular-nums' },
  // The "custom" row while naming (NewConditionRow): the input where its label was, error beside it.
  addCondBox: { display: 'inline-flex', alignItems: 'center', gap: 6 },
  addCondInput: {
    width: 96,
    background: UI.panelAlt,
    color: UI.text,
    border: `1px dashed ${UI.accent}`,
    borderRadius: 12,
    padding: '4px 10px',
    fontSize: 12,
    fontWeight: 600,
    outline: 'none'
  },
  addCondErr: { fontSize: 11, color: UI.err },
  // "all ☐" select-all control in the sample-name table's header cell.
  allCheck: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 4,
    fontSize: 10,
    color: UI.textMuted,
    cursor: 'pointer',
    whiteSpace: 'nowrap'
  },
  // Compact "invert" button in the sample-name table's header cell, on top of the select-all box.
  // The Map conditions chips + names table, with the connector overlay drawn over both.
  mapArea: {
    position: 'relative',
    flex: 1,
    minHeight: 0,
    display: 'flex',
    flexDirection: 'column',
    gap: 10
  },
  connectors: {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    overflow: 'hidden',
    pointerEvents: 'none',
    zIndex: 6
  },
  // The names table's select-all checkbox with the (square) invert button to its right.
  selectTools: { display: 'inline-flex', alignItems: 'center', gap: 4 },
  invertLink: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    flex: 'none',
    width: 18,
    height: 18,
    padding: 0,
    background: UI.panelAlt,
    color: UI.text,
    border: `1px solid ${UI.border}`,
    borderRadius: 4,
    boxSizing: 'border-box',
    cursor: 'pointer'
  },
  // Bounded scroll box for the data table (removed rows on top). Scrolls both axes so the full
  // set of columns is reachable without stretching the modal.
  // The unit chip: small and quiet beside a condition's name; muted italic while unset (a.u.).
  unitChip: {
    display: 'inline-flex',
    alignItems: 'center',
    marginLeft: 4,
    padding: '0 6px',
    borderWidth: 1,
    borderStyle: 'solid',
    borderRadius: 8,
    background: 'transparent',
    color: UI.text,
    fontSize: 10,
    fontWeight: 600,
    lineHeight: '15px',
    letterSpacing: 0,
    textTransform: 'none',
    cursor: 'pointer',
    whiteSpace: 'nowrap'
  },
  unitChipUnset: { color: UI.textMuted, fontStyle: 'italic', fontWeight: 500 },
  unitMenu: { padding: 4, gap: 0, minWidth: 96 },
  unitInput: {
    fontSize: 12,
    padding: '3px 6px',
    margin: '0 0 4px',
    border: `1px solid ${UI.border}`,
    borderRadius: 4,
    background: 'transparent',
    color: UI.text,
    width: 96
  },
  unitItem: {
    background: 'transparent',
    border: 'none',
    borderRadius: 4,
    color: UI.text,
    fontSize: 12,
    textAlign: 'left',
    padding: '3px 8px',
    cursor: 'pointer'
  },
  unitItemOn: { background: UI.border, fontWeight: 700 },
  nameTable: {
    borderCollapse: 'collapse',
    width: 'max-content',
    minWidth: '100%',
    fontFamily: MONO,
    fontSize: 12
  },
  // Label strip above the table; same left padding + monospace as the rows so the hidden text
  // reserves matching widths and the centred labels line up with the first row's substrings.
  rulerCell: {
    position: 'sticky',
    top: 0,
    zIndex: 2,
    // Little headroom: the Map conditions connectors curve down through the gap above the table and
    // this row's (hidden) text, ending just over the first row.
    padding: '4px 10px 2px',
    whiteSpace: 'nowrap',
    background: UI.panel,
    borderBottom: `1px solid ${UI.border}`
  },
  nameCell: { padding: '3px 10px', whiteSpace: 'nowrap', borderBottom: `1px solid ${UI.border}` },
  // Narrow leading column holding each row's active-checkbox (content-sized).
  // Left-aligned (not centred), so each row's checkbox sits under the header's select-all — which
  // shares its cell with the invert button.
  // Every row / select-all checkbox in the Conditions step's tables: the same look (accent tick)
  // and no browser margin, so they line up.
  rowCheck: { accentColor: UI.accent, cursor: 'pointer', margin: 0, verticalAlign: 'middle' },
  checkCell: {
    width: 1,
    padding: '3px 6px 3px 4px',
    textAlign: 'left',
    verticalAlign: 'middle',
    borderBottom: `1px solid ${UI.border}`
  },
  // Header cell for the select-all checkbox: sticky like the ruler, checkbox at the bottom so it
  // sits by the sample-name baseline rather than up in the angled-label headroom.
  rulerCheckCell: {
    position: 'sticky',
    top: 0,
    zIndex: 2,
    background: UI.panel,
    verticalAlign: 'bottom',
    paddingBottom: 3
  },
  // Active sample row: light/raised; tokens are clicked to tag (not text-selected).
  teachCell: { userSelect: 'none', background: UI.panelRaised },
  // Whole row is a click target (toggles active) — pointer everywhere but the paintable tokens.
  sampleRow: { cursor: 'pointer' },
  // Hovered-row tint: a translucent wash layered over whichever base background the cell has, so
  // it reads in both themes without a per-theme colour.
  hoverCell: { backgroundImage: 'linear-gradient(rgba(128,128,128,0.14), rgba(128,128,128,0.14))' },
  // Inactive row: greyed background + muted text, non-editable — shows its faint existing tags only.
  dimCell: { userSelect: 'none', background: UI.panelAlt, color: UI.textMuted }
}
