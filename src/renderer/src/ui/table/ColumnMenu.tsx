/** A data table column's sort + filter popover: ascending / descending, then a numeric range or
 *  a checklist of the values still available given the table's other filters. */
import { type RefObject, useEffect, useMemo, useRef } from 'react'
import { NumberInput } from '../controls/NumberInput'
import { ValueChecklist } from '../controls/ValueMultiSelect'
import { cssVars, PALETTES } from '../app/theme'
import { useUiTheme } from '../app/useUiTheme'
import type { Column, TableSource } from './DataTableView'
import { type ColType, type Filter, strKey } from './dataTableCells'
import { styles } from './dataTableStyles'

// ── per-column sort + filter popover ──────────────────────────────────────────────

export function ColumnMenu({
  src,
  rows,
  column,
  type,
  rect,
  tableScroller,
  filter,
  sortDir,
  onSort,
  onFilter,
  onClose
}: {
  src: TableSource
  /** the rows (indices into `src`) its value list draws from */
  rows: Int32Array
  column: Column
  type: ColType
  rect: DOMRect
  /** the table body's scroll container — its scrolling never detaches the (sticky) header */
  tableScroller: RefObject<HTMLElement | null>
  filter?: Filter
  sortDir: 'asc' | 'desc' | null
  onSort: (dir: 'asc' | 'desc' | null) => void
  onFilter: (f: Filter | null) => void
  onClose: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const mode = useUiTheme((s) => s.mode)

  useEffect(() => {
    const onDown = (e: MouseEvent): void => {
      const t = e.target as Element
      // A header cell toggles the menu itself on click; treating its mousedown as "outside" closed
      // the menu first, so the click then re-opened it and the header could never close it.
      if (ref.current && !ref.current.contains(t) && !t.closest?.('[data-col-menu]')) onClose()
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    // The menu is fixed to the header cell, so an ancestor scroll would detach it → close. But
    // NOT for scrolls inside the menu (its own value list scrolls) or of the table body (the header
    // is sticky; and applying a filter shrinks the body, clamping its scrollTop and firing a scroll
    // — which closed the menu on the first tick of any checkbox or keystroke in a range box).
    const onScroll = (e: Event): void => {
      const t = e.target as Node
      if (ref.current?.contains(t)) return
      const sc = tableScroller.current
      if (sc && (t === sc || sc.contains(t))) return
      onClose()
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onClose)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onClose)
    }
  }, [onClose, tableScroller])

  const distinct = useMemo(() => {
    if (type !== 'categorical') return []
    const set = new Set<string>()
    for (const i of rows) set.add(strKey(src.cell(column.key, i)))
    return [...set].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
  }, [src, rows, column.key, type])

  const selected = filter?.type === 'categorical' ? filter.selected : []

  const range = filter?.type === 'numeric' ? filter : { min: null, max: null }
  const setRange = (min: number | null, max: number | null): void =>
    onFilter(min == null && max == null ? null : { type: 'numeric', min, max })

  const MENU_W = 240
  const left = Math.max(6, Math.min(rect.left, window.innerWidth - MENU_W - 6))

  return (
    <div
      ref={ref}
      style={{
        ...cssVars(PALETTES[mode]),
        ...styles.menu,
        left,
        top: rect.bottom + 2,
        width: MENU_W
      }}
    >
      <div style={styles.menuRow}>
        <button
          className="oe-dt-btn"
          style={{ ...styles.sortBtn, ...(sortDir === 'asc' ? styles.sortActive : null) }}
          onClick={() => onSort(sortDir === 'asc' ? null : 'asc')}
        >
          ▲ Ascending
        </button>
        <button
          className="oe-dt-btn"
          style={{ ...styles.sortBtn, ...(sortDir === 'desc' ? styles.sortActive : null) }}
          onClick={() => onSort(sortDir === 'desc' ? null : 'desc')}
        >
          ▼ Descending
        </button>
      </div>
      <div style={styles.menuDivider} />
      {type === 'numeric' ? (
        <div style={styles.menuBody}>
          <div style={styles.menuLabel}>Range</div>
          <div style={styles.rangeRow}>
            <NumberInput
              optional
              style={styles.numInput}
              placeholder="min"
              value={range.min}
              onChange={(v) => setRange(v ?? null, range.max)}
            />
            <span style={styles.rangeDash}>–</span>
            <NumberInput
              optional
              style={styles.numInput}
              placeholder="max"
              value={range.max}
              onChange={(v) => setRange(range.min, v ?? null)}
            />
          </div>
          {filter && (
            <button className="oe-dt-btn" style={styles.clearBtn} onClick={() => onFilter(null)}>
              Clear filter
            </button>
          )}
        </div>
      ) : (
        // The app's searchable multi-select list (ui/controls/ValueMultiSelect): empty = unfiltered.
        <div style={styles.menuChecklist}>
          <ValueChecklist
            values={distinct}
            selected={selected}
            noun="value"
            labelOf={(v) => (v === '' ? '(blank)' : v)}
            onChange={(next) =>
              onFilter(next.length ? { type: 'categorical', selected: next } : null)
            }
          />
        </div>
      )}
    </div>
  )
}
