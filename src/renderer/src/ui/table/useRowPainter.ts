/** The data table's linked-selection painter: row elements tracked by gene id, the hovered and
 *  pinned genes painted straight onto them (zebra stripe included) without a React re-render, and
 *  a hover from another panel scrolled into view. */
import { type RefObject, useEffect, useRef } from 'react'
import { UI } from '../app/theme'
import { useSelection } from '../plot/useSelection'
import type { TableSource } from './DataTableView'
import { strKey } from './dataTableCells'
import type { VirtualRows } from './useVirtualRows'

// Row backgrounds, applied imperatively (see the painter below). Neutral
// tints rather than `accent` so they read the same in both themes; the inset bar marks
// a pin as sticky rather than transient.
const ALT_BG = 'rgba(255,255,255,0.02)'
const PIN_BG = 'rgba(128,128,128,0.18)'
const HOVER_BG = 'rgba(128,128,128,0.32)'
const PIN_BAR = `inset 3px 0 0 ${UI.accent}`

/** Track each drawn row (`trackRow` / `untrackRow`, from its ref callback) and keep the selection
 *  painted on them. `localHover` is true while the pointer is over this table (no follow-scroll
 *  then); `processed` the rows on show, as indices into `src`. */
export function useRowPainter({
  scrollRef,
  localHover,
  idKey,
  processed,
  src,
  vr
}: {
  scrollRef: RefObject<HTMLDivElement | null>
  localHover: RefObject<boolean>
  idKey: string
  processed: Int32Array
  src: TableSource
  vr: VirtualRows<HTMLTableSectionElement>
}): {
  trackRow: (id: string, el: HTMLTableRowElement | null, alt: boolean) => void
  untrackRow: (id: string, el: HTMLTableRowElement) => void
} {
  // Row elements by gene id — a Map per id because a gene can span several rows (long views),
  // and every one of them must light up. `alt` = zebra stripe.
  const rowEls = useRef(new Map<string, Map<HTMLTableRowElement, boolean>>())
  const trackRow = (id: string, el: HTMLTableRowElement | null, alt: boolean): void => {
    if (!id) return
    if (el) {
      let set = rowEls.current.get(id)
      if (!set) rowEls.current.set(id, (set = new Map()))
      set.set(el, alt)
    }
  }
  const untrackRow = (id: string, el: HTMLTableRowElement): void => {
    const set = rowEls.current.get(id)
    if (!set) return
    set.delete(el)
    if (set.size === 0) rowEls.current.delete(id)
  }
  // Paint the current selection onto the rows, and re-paint whenever it changes.
  // No dep array: it must also re-run after a sort/filter/search re-render, since
  // those recycle the row elements under different ids.
  useEffect(() => {
    let lastHover: string | null = null
    const paint = (): void => {
      const { hoverId, hoverMembers, pinnedIds } = useSelection.getState()
      // a hovered group (a STRING cluster, an enrichment term): its member genes' rows too
      const members = hoverMembers.length ? new Set(hoverMembers) : null
      for (const [id, els] of rowEls.current) {
        const hovered = id === hoverId || !!members?.has(id)
        const pinned = pinnedIds.has(id)
        const bar = pinned ? PIN_BAR : ''
        for (const [el, alt] of els) {
          const bg = hovered ? HOVER_BG : pinned ? PIN_BG : alt ? ALT_BG : 'transparent'
          if (el.style.background !== bg) el.style.background = bg
          if (el.style.boxShadow !== bar) el.style.boxShadow = bar
        }
      }
      // When the hover comes from another panel, bring the matching row into view —
      // a linked highlight is useless if it lands 400 rows below the fold. Scroll the
      // table's own container by hand rather than using scrollIntoView, which walks up
      // and scrolls every ancestor too — that yanked the whole dashboard to the table.
      if (hoverId && hoverId !== lastHover && !localHover.current) {
        const sc = scrollRef.current
        // A gene with several rows: bring its first (topmost) one into view.
        const el = rowEls.current.get(hoverId)?.keys().next().value
        if (sc && el) {
          const row = el.getBoundingClientRect()
          const box = sc.getBoundingClientRect()
          // The header is sticky, so treat the area under it as covered.
          const headH = sc.querySelector('thead')?.getBoundingClientRect().height ?? 0
          if (row.top < box.top + headH) sc.scrollTop += row.top - box.top - headH
          else if (row.bottom > box.bottom) sc.scrollTop += row.bottom - box.bottom
        } else if (sc && idKey && sc.offsetParent !== null) {
          // Its row is outside the rendered window: scroll to where it sits by index — the scroll
          // renders it, and this painter (re-run after every render) then lights it.
          const k = processed.findIndex((i) => strKey(src.cell(idKey, i)) === hoverId)
          if (k >= 0)
            vr.scrollToIndex(k, sc.querySelector('thead')?.getBoundingClientRect().height ?? 0)
        }
      }
      lastHover = hoverId
    }
    paint()
    return useSelection.subscribe(paint)
  })
  return { trackRow, untrackRow }
}
