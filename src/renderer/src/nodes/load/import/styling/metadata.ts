/** The Metadata step's styles: the annotation panel, its category buttons, and the dropdown
 *  menus the annotation fields (and the unit chip) open. */
import type { CSSProperties } from 'react'
import { UI } from '../../../../ui/app/theme'

export const metadataStyles: Record<string, CSSProperties> = {
  // Categorical filter: a select-style button that opens an in-card multiselect list.
  dropdownBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 8,
    minWidth: 120,
    justifyContent: 'space-between',
    background: UI.panel,
    color: UI.text,
    border: `1px solid ${UI.border}`,
    borderRadius: 5,
    padding: '4px 10px',
    fontSize: 12,
    fontWeight: 600,
    cursor: 'pointer'
  },
  dropdownCaret: { fontSize: 8, color: UI.textMuted },
  // Floating menu portalled to <body>, positioned just below the button (fixed, so the modal's
  // scroll area can't clip it).
  dropdownMenu: {
    position: 'fixed',
    zIndex: 9999,
    border: `1px solid ${UI.border}`,
    borderRadius: 6,
    background: UI.panel,
    padding: 8,
    display: 'flex',
    flexDirection: 'column',
    gap: 6,
    boxShadow: '0 10px 30px rgba(0,0,0,0.45)'
  },
  dropdownTools: { display: 'flex', gap: 12 },
  dropdownList: {
    display: 'flex',
    flexDirection: 'column',
    gap: 2,
    maxHeight: 200,
    overflow: 'auto'
  },
  dropdownItem: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    fontSize: 12,
    color: UI.text,
    cursor: 'pointer',
    padding: '2px 4px',
    fontVariantNumeric: 'tabular-nums'
  },
  dropdownItemOff: { color: UI.textMuted, textDecoration: 'line-through' },
  annPanel: {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
    padding: '8px 10px',
    border: `1px solid ${UI.border}`,
    borderRadius: 6,
    background: UI.panelAlt
  },
  annTitle: { fontSize: 12, fontWeight: 700, color: UI.text, flex: '0 0 auto' },
  annFields: { display: 'inline-flex', flexWrap: 'wrap', gap: 10 },
  // Fetch / Re-fetch on a row of their own, below the options.
  annActions: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'flex-start',
    gap: 10,
    flex: '1 1 100%'
  },
  // One annotation category chip: [☐ Label n/m ▾] — the box picks the whole category, the label
  // opens its member list.
  annCatBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    background: UI.panel,
    color: UI.text,
    border: `1px solid ${UI.border}`,
    borderRadius: 5,
    padding: '3px 8px 3px 6px',
    fontSize: 12,
    fontWeight: 600,
    userSelect: 'none'
  },
  annCatLabel: { display: 'inline-flex', alignItems: 'center', gap: 6 },
  annCatCount: { fontSize: 10, fontWeight: 500, color: UI.textMuted },
  annSoon: { marginLeft: 'auto', fontSize: 10, color: UI.textMuted, fontStyle: 'italic' },
  // beside the buttons, taking the rest of the row and wrapping within it
  annNote: { flex: '1 1 0', minWidth: 0, marginTop: 0 },
  // the releases the annotations came from, a row of their own under the buttons
  annSources: { flex: '1 1 100%', fontSize: 11, color: UI.textMuted },
  dbSearchToggle: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 5,
    fontSize: 12,
    color: UI.text,
    cursor: 'pointer'
  }
}
