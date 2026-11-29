import { type CSSProperties, Fragment, useCallback, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { IconSearch } from '../genes/GeneSelectMenu'
import { GENE_LIST_STYLES } from '../genes/geneListStyles'
import { UI } from '../app/theme'
import { useSelection } from '../plot/useSelection'
import { TABLE_SCROLL, useStickyGutter } from './useStickyGutter'
import { longestText, useVirtualRows } from './useVirtualRows'
import { ProbeRow, VirtualTbody } from './VirtualRows'
import {
  arraySource,
  cellText,
  type ColType,
  type Filter,
  inferType,
  LABEL_SEP,
  strKey
} from './dataTableCells'
import { useRowPainter } from './useRowPainter'
import { useTableEdges } from './useTableEdges'
import { styles } from './dataTableStyles'
import { ColumnMenu } from './ColumnMenu'

export interface Column {
  key: string
  /** header text; ` · ` separates parts (e.g. the conditions of a sample), each shown on its own
   *  line so long multi-condition labels don't make the column wide */
  label: string
  /** the header as named lines (e.g. a sample's conditions: cell WT / dose 10 / rep 1): each
   *  value on its own line with its name in small faint text to its left. Overrides splitting
   *  `label` (which still names the column everywhere else). */
  labelLines?: HeaderLine[]
  align?: 'left' | 'right'
  format?: (v: unknown) => string
  /** optional per-cell style (e.g. a heat-map background + matching text colour); undefined =
   *  default cell. A solid background overrides the row's zebra/hover tint for that cell. */
  cellStyle?: (v: unknown) => CSSProperties | undefined
}

/** One line of a stacked column header: a condition's (faint) name and its value. */
export interface HeaderLine {
  key: string
  value: string
}

/** A table's rows by index, without being an array of them: what a large columnar result shows
 *  through (its cells read straight off its columns), so a table of hundreds of thousands of rows
 *  sorts, filters and searches without building them — only the rows on screen are (`row`). */
export interface TableSource {
  n: number
  /** row i's value in column `key` — what search, filters, sort and the column menus read */
  cell: (key: string, i: number) => unknown
  /** row i as a display row (its cells by column key) — built only for the rows shown */
  row: (i: number) => Record<string, unknown>
}

interface DataTableProps {
  columns: Column[]
  /** the display rows, or a source of them (TableSource) */
  rows: Array<Record<string, unknown>> | TableSource
  caption?: string
  /** row field holding the linked-selection feature id; '' opts the table out */
  idKey?: string
  /** a column's display cap, by column key: a longer value is cut to this many characters with
   *  "…" (its full text on hover). Display only — search, filters, sort and copy see it whole. */
  maxChars?: Record<string, number>
}
interface SortState {
  key: string
  dir: 'asc' | 'desc'
}

/** Scrollable table with global search, per-column sort + filter, and a reset. */
export function DataTableView({ columns, rows, idKey = 'uniqID', maxChars }: DataTableProps) {
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<SortState | null>(null)
  const [filters, setFilters] = useState<Record<string, Filter>>({})
  const [menu, setMenu] = useState<{ key: string; rect: DOMRect } | null>(null)
  // "Show only selected" narrows the table to the pinned genes so they're easy to find
  // and unpin. Subscribe to `pinnedIds` (changes only on click — no hover churn) so the
  // toolbar count + this filter stay live; hover highlighting stays imperative below.
  const [selectedOnly, setSelectedOnly] = useState(false)
  const pinnedIds = useSelection((s) => s.pinnedIds)
  const clearPins = useSelection((s) => s.clearPins)

  // Linked selection: rows share the plots' `uniqID` key, so hovering/clicking a row
  // drives the same store the charts read (and vice versa).
  //
  // Deliberately NOT subscribed with the `useSelection(...)` hook: a table shows
  // hundreds of rows, and re-rendering all of them on every hover made a mouse move
  // over any plot cost ~120ms of React work. The highlight is painted straight onto
  // the row elements instead (same imperative approach PlotlyChart uses).
  const scrollRef = useRef<HTMLDivElement>(null)
  // True while the pointer is over this table — suppresses the follow-scroll so the
  // rows don't shift under the cursor we're hovering with.
  const localHover = useRef(false)
  useStickyGutter(scrollRef)
  const src = useMemo(() => (Array.isArray(rows) ? arraySource(rows) : rows), [rows])

  // A column's type is read only by a sort and by its menu — so it's inferred on first ask and
  // kept, not for every column up front (a whole scan of a long table per column).
  const colType = useMemo(() => {
    const t: Record<string, ColType> = {}
    return (key: string): ColType => (t[key] ??= inferType(key, src))
  }, [src])

  const fmt = (c: Column, v: unknown): string => (c.format ? c.format(v) : strKey(v))

  // Whether a row survives the search, the selected-only switch and every column filter — except
  // `skipKey`'s own, so a column's menu can list the values still available given everything ELSE.
  const passes = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (i: number, skipKey?: string): boolean => {
      if (
        selectedOnly &&
        pinnedIds.size > 0 &&
        !pinnedIds.has(idKey ? strKey(src.cell(idKey, i)) : '')
      )
        return false
      for (const c of columns) {
        const f = filters[c.key]
        if (!f || c.key === skipKey) continue
        const v = src.cell(c.key, i)
        if (f.type === 'categorical') {
          if (f.selected.length && !f.selected.includes(strKey(v))) return false
        } else {
          const n = typeof v === 'number' ? v : Number(v)
          if (!Number.isFinite(n)) return false
          if (f.min != null && n < f.min) return false
          if (f.max != null && n > f.max) return false
        }
      }
      if (q) {
        let hit = false
        for (const c of columns) {
          if (fmt(c, src.cell(c.key, i)).toLowerCase().includes(q)) {
            hit = true
            break
          }
        }
        if (!hit) return false
      }
      return true
    }
  }, [src, columns, filters, query, selectedOnly, pinnedIds, idKey])

  const narrowed = query.trim() !== '' || Object.keys(filters).length > 0 || selectedOnly
  /** Every row's index, in order (what's shown with nothing narrowed or sorted). */
  const all = useMemo(() => Int32Array.from({ length: src.n }, (_, i) => i), [src])
  // The rows on show, as indices into the source: narrowed, then sorted (stable — ties keep their
  // order). Cells are read for the sort key only, never whole rows.
  const processed = useMemo((): Int32Array => {
    // Nothing to narrow by: every row passes, so skip the per-row check (a long table's whole scan).
    let out = narrowed ? all.filter((i) => passes(i)) : all
    if (sort) {
      const { key, dir } = sort
      const sign = dir === 'asc' ? 1 : -1
      const order = Array.from(out)
      if (colType(key) === 'numeric') {
        const at = new Map<number, number>()
        for (const i of order) at.set(i, Number(src.cell(key, i)))
        order.sort((a, b) => {
          const an = at.get(a)!
          const bn = at.get(b)!
          const aok = Number.isFinite(an)
          const bok = Number.isFinite(bn)
          return sign * (aok && bok ? an - bn : aok ? -1 : bok ? 1 : 0)
        })
      } else {
        const at = new Map<number, string>()
        for (const i of order) at.set(i, strKey(src.cell(key, i)))
        order.sort((a, b) => {
          const as = at.get(a)!
          const bs = at.get(b)!
          return sign * (as < bs ? -1 : as > bs ? 1 : 0)
        })
      }
      out = Int32Array.from(order)
    }
    return out
  }, [src, all, passes, sort, colType, narrowed])

  // The rows a column's menu draws its value list from: everything that passes the search and the
  // OTHER columns' filters (not this column's own, or unticked values would disappear from the
  // list and could never be re-ticked).
  const menuRows = useMemo(
    () => (menu ? all.filter((i) => passes(i, menu.key)) : all),
    [all, passes, menu]
  )

  // Every row that passes is reachable by scrolling; only those in view are built (from the
  // source, each keyed by its index there — unique, as a long table has many rows per gene, and
  // stable across filtering) and drawn (ui/table/VirtualRows).
  const scroller = useCallback(() => scrollRef.current, [])
  const vr = useVirtualRows<HTMLTableSectionElement>(processed.length, { scroller })
  // Each column's longest text (over the rows that pass — a sample of a long table), laid out in a
  // hidden probe row so the auto layout sizes the columns as it would with every row in the DOM,
  // and they don't jump as rows with longer values scroll into the window.
  const widest = useMemo(
    () =>
      columns.map((c) =>
        longestText(
          processed.length,
          (k) => cellText(c, src.cell(c.key, processed[k]), maxChars).cut
        )
      ),
    [columns, processed, src, maxChars]
  )
  const active =
    query.trim() !== '' || sort != null || Object.keys(filters).length > 0 || selectedOnly

  // Linked selection painted onto the rows (ui/table/useRowPainter); then the edge fades'
  // measure (ui/table/useTableEdges).
  const { trackRow, untrackRow } = useRowPainter({
    scrollRef,
    localHover,
    idKey,
    processed,
    src,
    vr
  })
  const { edges, measureEdges } = useTableEdges(scrollRef)

  const reset = (): void => {
    setQuery('')
    setSort(null)
    setFilters({})
    setMenu(null)
    setSelectedOnly(false)
  }

  const openMenu = (key: string, el: HTMLElement): void => {
    setMenu((m) => (m?.key === key ? null : { key, rect: el.getBoundingClientRect() }))
  }

  const menuCol = menu ? columns.find((c) => c.key === menu.key) : undefined

  return (
    <div style={styles.wrap}>
      <div style={styles.toolbar}>
        {/* The magnifier inside the field, at its left — as the gene selector's search. */}
        <div style={{ ...GENE_LIST_STYLES.searchWrap, flex: 1, minWidth: 0 }}>
          <span style={{ ...GENE_LIST_STYLES.searchIcon, color: UI.textMuted }}>
            <IconSearch />
          </span>
          <input
            style={styles.search}
            placeholder="Search all columns…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        {pinnedIds.size > 0 && (
          <>
            <button
              className="oe-dt-btn"
              style={{ ...styles.selBtn, ...(selectedOnly ? styles.selBtnOn : null) }}
              onClick={() => setSelectedOnly((v) => !v)}
              title="Show only the selected (pinned) genes"
            >
              ★ {pinnedIds.size} selected
            </button>
            <button
              className="oe-dt-btn"
              style={styles.reset}
              onClick={() => {
                clearPins()
                setSelectedOnly(false)
              }}
              title="Deselect all genes"
            >
              Clear
            </button>
          </>
        )}
        <button
          className="oe-dt-btn"
          style={{ ...styles.reset, opacity: active ? 1 : 0.45 }}
          onClick={reset}
          disabled={!active}
          title="Clear search, sort and filters"
        >
          Reset
        </button>
      </div>
      {/* The scroller sits in a positioned box so the edge fades can overlay it. */}
      <div style={styles.scrollBox}>
        {/* The scrollbars span only what scrolls — below the sticky header (ui/table/useStickyGutter). */}
        <div
          className={TABLE_SCROLL}
          style={styles.scroll}
          ref={scrollRef}
          onScroll={measureEdges}
          onMouseEnter={() => {
            localHover.current = true
          }}
          onMouseLeave={() => {
            localHover.current = false
            if (idKey) useSelection.getState().clearHover()
          }}
        >
          <table style={styles.table}>
            <thead>
              <tr>
                {columns.map((c) => {
                  const sorted = sort?.key === c.key ? sort.dir : null
                  const filtered = !!filters[c.key]
                  return (
                    <th
                      key={c.key}
                      className="oe-dt-th"
                      data-col-menu
                      onClick={(e) => openMenu(c.key, e.currentTarget)}
                      style={{
                        ...styles.th,
                        textAlign: 'center',
                        color: filtered || sorted ? UI.accent : UI.text
                      }}
                      title="Sort & filter"
                    >
                      <span style={styles.thInner}>
                        {c.labelLines?.length ? (
                          // Name | value per line; the names right-aligned against their values.
                          <span style={styles.thLines}>
                            {c.labelLines.map((l, i) => (
                              <Fragment key={i}>
                                <span style={styles.thKey}>{l.key}</span>
                                <span style={styles.thValue}>{l.value}</span>
                              </Fragment>
                            ))}
                          </span>
                        ) : (
                          <span style={styles.thLabel}>
                            {c.label.split(LABEL_SEP).map((part, i) => (
                              <span key={i}>{part}</span>
                            ))}
                          </span>
                        )}
                        {sorted && <span>{sorted === 'asc' ? '▲' : '▼'}</span>}
                        {filtered && <span style={styles.filterDot} />}
                        <span style={styles.caret}>▾</span>
                      </span>
                    </th>
                  )
                })}
              </tr>
            </thead>
            <VirtualTbody
              vr={vr}
              count={processed.length}
              span={columns.length}
              row={(i) => {
                const at = processed[i]
                const r = src.row(at)
                const id = idKey ? strKey(r[idKey]) : ''
                const alt = i % 2 === 1
                return (
                  <tr
                    key={`${id}\u0000${at}`}
                    ref={(el) => {
                      // React 19 ref callbacks may return a cleanup; this one tracks the element
                      // explicitly so the map never holds a stale row.
                      trackRow(id, el, alt)
                      return () => {
                        if (el) untrackRow(id, el)
                      }
                    }}
                    onMouseEnter={id ? () => useSelection.getState().setHover(id) : undefined}
                    // Click toggles the gene's pin — the same gesture as clicking a point in a plot —
                    // so selecting a second row adds to the selection instead of replacing it.
                    onClick={id ? () => useSelection.getState().togglePin(id) : undefined}
                    // Background is owned by the imperative painter above (which also
                    // draws the zebra stripe), so React must not set it here and fight it.
                    style={{ cursor: id ? 'pointer' : undefined }}
                  >
                    {columns.map((c) => {
                      // Cut to the column's display cap (maxChars) — the full text on hover.
                      const { text, cut } = cellText(c, r[c.key], maxChars)
                      return (
                        <td
                          key={c.key}
                          style={{
                            ...styles.td,
                            textAlign: c.align ?? 'left',
                            ...c.cellStyle?.(r[c.key])
                          }}
                          title={cut !== text ? text : undefined}
                        >
                          {cut}
                        </td>
                      )
                    })}
                  </tr>
                )
              }}
              // the column-width probe (see `widest`)
              tail={<ProbeRow texts={widest} cellStyle={styles.td} />}
            />
          </table>
        </div>
        {/* Faint fades where rows run on out of view: under the sticky header once scrolled down,
          and at the bottom while there's more below. Overlays — they never take a click. */}
        {edges.top && (
          <div
            style={{ ...styles.fade, ...styles.fadeTop, top: edges.head, right: edges.barY }}
            aria-hidden
          />
        )}
        {edges.bottom && (
          <div
            style={{ ...styles.fade, ...styles.fadeBottom, bottom: edges.barX, right: edges.barY }}
            aria-hidden
          />
        )}
      </div>
      <div style={styles.footer}>
        {processed.length.toLocaleString()} rows
        {processed.length !== src.n ? ` (filtered from ${src.n.toLocaleString()})` : ''}
      </div>

      {menu &&
        menuCol &&
        createPortal(
          <ColumnMenu
            src={src}
            rows={menuRows}
            column={menuCol}
            type={colType(menu.key)}
            rect={menu.rect}
            tableScroller={scrollRef}
            filter={filters[menu.key]}
            sortDir={sort?.key === menu.key ? sort.dir : null}
            onSort={(dir) => setSort(dir ? { key: menu.key, dir } : null)}
            onFilter={(f) =>
              setFilters((prev) => {
                const next = { ...prev }
                if (f) next[menu.key] = f
                else delete next[menu.key]
                return next
              })
            }
            onClose={() => setMenu(null)}
          />,
          document.body
        )}
    </div>
  )
}
