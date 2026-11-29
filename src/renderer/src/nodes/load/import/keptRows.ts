/**
 * The interactive import's Filtering step applied to the matrix rows: the filters in force (a Filter
 * column with something dropped or a range set), whether a row passes them, and every row kept —
 * what the Metadata step lists and the annotation fetch reads.
 */
import { filterOn, type FilterSpec } from '../../../engine'

export interface ActiveFilter {
  col: string
  drop: Set<string>
  spec: FilterSpec
}

/** The Filter columns whose filter is on, with their dropped values as a set. */
export function activeFiltersOf(
  filterCols: string[],
  filters: Record<string, FilterSpec>
): ActiveFilter[] {
  return filterCols
    .filter((c) => filters[c] && filterOn(filters[c]))
    .map((c) => ({ col: c, drop: new Set(filters[c].drop ?? []), spec: filters[c] }))
}

/** Does a row survive every active filter: not a dropped value, and within any range (a number)? */
export function rowPasses(r: Record<string, string>, active: ActiveFilter[]): boolean {
  for (const { col, drop, spec } of active) {
    const raw = (r[col] ?? '').trim()
    if (drop.size > 0 && drop.has(raw)) return false
    if (spec.min != null || spec.max != null) {
      const x = Number(raw)
      if (
        !Number.isFinite(x) ||
        (spec.min != null && x < spec.min) ||
        (spec.max != null && x > spec.max)
      )
        return false
    }
  }
  return true
}

/** Every row the Filtering step keeps (all of them when no filter is on), and how many. */
export function keptRowsOf(
  allRows: Record<string, string>[],
  filterCols: string[],
  filters: Record<string, FilterSpec>
): { rows: Record<string, string>[]; total: number } {
  const active = activeFiltersOf(filterCols, filters)
  if (active.length === 0) return { rows: allRows, total: allRows.length }
  const rows: Record<string, string>[] = []
  let total = 0
  for (const r of allRows) {
    if (rowPasses(r, active)) {
      total++
      rows.push(r)
    }
  }
  return { rows, total }
}
