/** The data table's edge fades: whether rows run on above (hidden under the sticky header) or below
 *  the visible window, where the stuck header ends and how thick the scrollbars are — so the fades
 *  sit between the header and the scrollbars. Re-measured on scroll and on resize. */
import { type RefObject, useEffect, useState } from 'react'

export interface TableEdges {
  top: boolean
  bottom: boolean
  /** the stuck header's bottom, inside the scroller (where the top fade starts) */
  head: number
  /** the horizontal / vertical scrollbars' thickness */
  barX: number
  barY: number
}

/** The table's edges, and the measure its scroller calls on scroll. */
export function useTableEdges(scrollRef: RefObject<HTMLDivElement | null>): {
  edges: TableEdges
  measureEdges: () => void
} {
  // Whether rows run on above (hidden under the sticky header) or below the visible window, and
  // the header's height (where the top fade starts). Set only when one changes, so a scroll
  // doesn't re-render the table.
  const [edges, setEdges] = useState<TableEdges>({
    top: false,
    bottom: false,
    head: 0,
    barX: 0,
    barY: 0
  })
  const measureEdges = (): void => {
    const sc = scrollRef.current
    // Hidden (display:none — a Results tab switched away from) measures all zeros: keep the last
    // edges, so hiding and showing the tab doesn't re-render every row twice.
    if (!sc || sc.offsetParent === null) return
    const top = sc.scrollTop > 1
    const bottom = sc.scrollTop + sc.clientHeight < sc.scrollHeight - 1
    // Where the stuck header ends inside the scroller: a header CELL's bottom edge (the cells are
    // what's sticky — the <thead> box itself scrolls away with the rows), rounded down so the fade
    // butts against it rather than leaving a slit.
    const th = sc.querySelector('th')
    const head = th
      ? Math.max(0, Math.floor(th.getBoundingClientRect().bottom - sc.getBoundingClientRect().top))
      : 0
    // The scrollbars' thickness (vertical, horizontal), so the fades stop short of them.
    const barY = sc.offsetWidth - sc.clientWidth
    const barX = sc.offsetHeight - sc.clientHeight
    setEdges((e) =>
      e.top === top && e.bottom === bottom && e.head === head && e.barX === barX && e.barY === barY
        ? e
        : { top, bottom, head, barX, barY }
    )
  }
  // Re-measure when the box or its content resizes (a tile resize, a filter shrinking the rows).
  // No measure of its own on mount: the observer reports each box once as it starts watching,
  // after the browser has laid the page out — measuring here instead forced that layout early,
  // once per table, while the rest of a tab's tiles were still mounting.
  useEffect(() => {
    const sc = scrollRef.current
    if (!sc) return
    const ro = new ResizeObserver(() => measureEdges())
    ro.observe(sc)
    const table = sc.querySelector('table')
    if (table) ro.observe(table)
    return () => ro.disconnect()
    // mount-only, as before the split: the ref is the table's own, and measureEdges reads only it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return { edges, measureEdges }
}
