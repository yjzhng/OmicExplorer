/** The data table's cell logic: an array of rows as a TableSource, a cell's text (cut to its
 *  column's display cap), a column's inferred type, the filter shapes its column menus set, and the
 *  `fixed` number format result tables use for their value columns. */
import { truncateLabel } from '../plot/plotAxes'
import type { Column, TableSource } from './DataTableView'

/** An array of display rows as a TableSource. */
export const arraySource = (rows: ReadonlyArray<Record<string, unknown>>): TableSource => ({
  n: rows.length,
  cell: (key, i) => rows[i][key],
  row: (i) => rows[i]
})

export type ColType = 'numeric' | 'categorical'
export type Filter =
  | { type: 'categorical'; selected: string[] }
  | { type: 'numeric'; min: number | null; max: number | null }

export const strKey = (v: unknown): string => (v == null ? '' : String(v))

/** The separator matrix views join a column's parts with; the header stacks them as lines. */
export const LABEL_SEP = ' · '

/** A cell's text, and that cut to its column's display cap (maxChars). */
export function cellText(
  c: Column,
  v: unknown,
  maxChars: Record<string, number> | undefined
): { text: string; cut: string } {
  const text = c.format ? c.format(v) : strKey(v)
  const cap = maxChars?.[c.key]
  return { text, cut: cap && text.length > cap ? truncateLabel(text, cap) : text }
}

/** A column is numeric when every non-blank sampled value parses as a finite number. */
export function inferType(key: string, src: TableSource): ColType {
  let sawNumber = false
  for (let i = 0; i < src.n; i++) {
    const v = src.cell(key, i)
    if (v == null || v === '') continue
    if (typeof v === 'boolean') return 'categorical'
    const n = typeof v === 'number' ? v : Number(v)
    if (!Number.isFinite(n)) return 'categorical'
    sawNumber = true
  }
  return sawNumber ? 'numeric' : 'categorical'
}

/** Format a numeric cell to `digits` decimals; a missing value shows as "NaN". A real 0 still
 *  shows as "0.000" — only null/undefined/'' (and non-numeric text) are treated as missing. The
 *  null/'' guard must come before Number(), which coerces both to 0 (a finite value). */
export function fixed(digits: number) {
  return (v: unknown): string => {
    if (v == null || v === '') return 'NaN'
    const n = typeof v === 'number' ? v : Number(v)
    return Number.isFinite(n) ? n.toFixed(digits) : 'NaN'
  }
}
