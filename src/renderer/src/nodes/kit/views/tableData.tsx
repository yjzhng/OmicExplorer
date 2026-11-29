/** The table pieces every result's table shares: rows with their flat custom-condition keys, the
 *  condition columns, a long table over a columnar view (longSource), which matrix fields carry
 *  values, and the gene × column pivot (pivotOver) the matrix views are built on. */
import type { CSSProperties } from 'react'
import {
  type ConditionKey,
  condLabel,
  condPresent,
  condsIn,
  customCond,
  customSlug,
  isCustomCond,
  isNumericCond,
  type NumericConds,
  type RowView
} from '../../../engine'
import { axisTitle, type CondUnits } from '../../../graph/config/units'
import { divergeStyle, heatStyle, valueRange } from '../../../ui/color/colormap'
import type { Column, HeaderLine, TableSource } from '../../../ui/table/DataTableView'
import { fixed } from '../../../ui/table/dataTableCells'
import { type PaletteRef, ROLE_DEFAULTS } from '../../../ui/color/palettes'
import type { PivotSource } from './common'
import { groupByGene } from './helpers'
import type { MatrixField } from './tables'

/** A table row's custom condition values hoisted to flat `@slug` keys. DataTableView addresses a
 *  cell by one column key, and the `@` prefix (the custom condition key itself) can't collide with
 *  a result column's name the way a bare slug like `effect` could. */
export function flatConds(r: { extra?: Record<string, string> }): Record<string, unknown> {
  return Object.fromEntries(Object.entries(r.extra ?? {}).map(([k, v]) => [customCond(k), v]))
}
/** Add `gene` and the flat custom condition keys to each row, ready for DataTableView. */
export function tableRows<T extends { uniqID: string; extra?: Record<string, string> }>(
  rows: T[],
  displayMap: Record<string, string>
): Record<string, unknown>[] {
  return groupByGene(rows).map((r) => ({
    ...r,
    gene: displayMap[r.uniqID] ?? '',
    ...flatConds(r)
  }))
}
/** The condition columns a table shows: presets in hierarchy order then the custom conditions,
 *  each included only when the rows carry a value for it. Numeric conditions right-align; the
 *  column key is the condition key itself (`@slug` for a custom one — see flatConds). `only`
 *  restricts which PRESETS are eligible (a contrast table carries no cmpd of its own, say);
 *  custom conditions are always eligible. */
export function condColumns(
  rows: Array<{ extra?: Record<string, string> }>,
  numeric: NumericConds,
  only?: ConditionKey[],
  /** the imported units: a numeric condition's column says its unit — `dose (nM)` */
  units?: CondUnits
): Column[] {
  return condsIn(rows)
    .filter((c) => (only ? only.includes(c) || isCustomCond(c) : true) && condPresent(rows, c))
    .map((c) => ({
      key: c,
      label: units ? axisTitle(c, units) : condLabel(c),
      ...(isNumericCond(c, numeric) ? { align: 'right' as const } : null)
    }))
}
/** Pivot result rows into a gene × column matrix showing ONE field per cell. `colOf` names the
 *  column a row belongs to (comparison + context, or the contrast's context tuple); columns keep
 *  first-seen order unless `order` sorts them. Numeric fields are heat-coloured: a diverging RdBu
 *  scale when the values are signed (fold changes, differences), the sequential scale otherwise
 *  (−log p/q, means, SDs). Read through a PivotSource — a large columnar result off its columns
 *  (rowView), its rows never built. */
export function pivotOver<T>(
  src: PivotSource<T>,
  displayMap: Record<string, string>,
  field: MatrixField,
  colOf: (r: T) => string,
  order?: (a: string, b: string) => number,
  /** a column's header as named lines (from its first row) */
  linesOf?: (r: T) => HeaderLine[],
  /** the fold-change palette a signed value's cell is coloured on */
  palettes: { fc: PaletteRef; data: PaletteRef } = {
    fc: ROLE_DEFAULTS.fc,
    data: ROLE_DEFAULTS.data
  },
  /** a column whose values are unsigned (a two-way ANOVA term's effect sizes): listed first, and
   *  coloured on their own sequential scale rather than the signed columns' diverging one */
  unsignedOf?: (r: T) => boolean
): { columns: Column[]; rows: Record<string, unknown>[] } {
  const colKeys: string[] = []
  const colSeen = new Set<string>()
  const colLines = new Map<string, HeaderLine[]>()
  const byUid = new Map<string, Record<string, unknown>>()
  const uidOrder: string[] = []
  const values: number[] = []
  const unsignedValues: number[] = []
  const unsignedCols = new Set<string>()
  for (let i = 0; i < src.n; i++) {
    const r = src.ctx(i)
    const col = colOf(r)
    if (!colSeen.has(col)) {
      colSeen.add(col)
      colKeys.push(col)
      if (linesOf) colLines.set(col, linesOf(r))
      if (unsignedOf?.(r)) unsignedCols.add(col)
    }
    const uid = src.uid(i)
    let row = byUid.get(uid)
    if (!row) {
      row = { uniqID: uid, gene: displayMap[uid] ?? '' }
      byUid.set(uid, row)
      uidOrder.push(uid)
    }
    const v = src.value(i)
    row[`c¦${col}`] = v
    if (!field.text && typeof v === 'number' && Number.isFinite(v))
      (unsignedCols.has(col) ? unsignedValues : values).push(v)
  }
  if (order) colKeys.sort(order)
  // a column with nothing under this field leaves the matrix (a 2×2 has no effect size, a term no
  // log₂FC)
  const filled = new Set<string>()
  for (let i = 0; i < src.n; i++) {
    const r = src.ctx(i)
    const v = src.value(i)
    if (v != null && v !== '' && !(typeof v === 'number' && !Number.isFinite(v)))
      filled.add(colOf(r))
  }
  for (let i = colKeys.length - 1; i >= 0; i--) if (!filled.has(colKeys[i])) colKeys.splice(i, 1)
  // the unsigned columns first (a two-way ANOVA's terms, ahead of its 2×2s)
  if (unsignedCols.size)
    colKeys.sort((a, b) => Number(unsignedCols.has(b)) - Number(unsignedCols.has(a)))
  let cell: ((v: unknown) => CSSProperties | undefined) | undefined
  let unsignedCell: ((v: unknown) => CSSProperties | undefined) | undefined
  if (!field.text) {
    const signed = values.some((v) => v < 0)
    cell = signed
      ? divergeStyle(
          values.reduce((m, v) => Math.max(m, Math.abs(v)), 0),
          palettes.fc
        )
      : heatStyle(valueRange(values), palettes.data)
    if (unsignedValues.length) unsignedCell = heatStyle(valueRange(unsignedValues), palettes.data)
  }
  const columns: Column[] = [
    { key: 'uniqID', label: 'uniqID' },
    { key: 'gene', label: 'gene' },
    ...colKeys.map((col): Column => ({
      key: `c¦${col}`,
      label: col,
      labelLines: colLines.get(col),
      align: field.text ? 'left' : 'right',
      format: field.text ? undefined : fixed(3),
      cellStyle: unsignedCols.has(col) ? unsignedCell : cell
    }))
  ]
  return { columns, rows: uidOrder.map((u) => byUid.get(u)!) }
}
/** presentFields over a view (its columns read, no row built). */
export function presentFieldsOf<T>(view: RowView<T>, all: MatrixField[]): MatrixField[] {
  return all.filter((f) => {
    const col = view.col(f.key)
    for (let i = 0; i < view.n; i++) {
      const v = col(i)
      if (v != null && v !== '' && (f.text || Number.isFinite(v as number))) return true
    }
    return false
  })
}
/** presentFields over cell readers (`cell(key)(i)` row i's value; no row built). */
export function presentFieldsBy(
  n: number,
  cell: (key: string) => (i: number) => unknown,
  all: MatrixField[]
): MatrixField[] {
  return all.filter((f) => {
    const col = cell(f.key)
    for (let i = 0; i < n; i++) {
      const v = col(i)
      if (v != null && v !== '' && (f.text || Number.isFinite(v as number))) return true
    }
    return false
  })
}
/** tableRows over a view, as a table source: the rows grouped by gene (groupByGene's order), each
 *  cell read off its column, and a display row built only for the rows the table shows. */
export function longSource<T extends { uniqID: string; extra?: Record<string, string> }>(
  view: RowView<T>,
  displayMap: Record<string, string>,
  /** a field's values by view row (default: its column) — for cells a table works out */
  cellOf: (key: string) => (i: number) => unknown = view.col,
  /** a built row as the table shows it (default: as it is) */
  shape: (o: T) => T = (o) => o
): TableSource {
  const uid = view.col('uniqID')
  const extra = view.col('extra')
  const blocks = new Map<unknown, number[]>()
  for (let i = 0; i < view.n; i++) {
    const u = uid(i)
    let b = blocks.get(u)
    if (!b) blocks.set(u, (b = []))
    b.push(i)
  }
  const order = Int32Array.from([...blocks.values()].flat())
  const built = new Map<number, Record<string, unknown>>()
  return {
    n: order.length,
    cell: (key, j) => {
      const i = order[j]
      if (key === 'gene') return displayMap[uid(i) as string] ?? ''
      const c = key as ConditionKey
      if (isCustomCond(c)) return (extra(i) as Record<string, string> | undefined)?.[customSlug(c)]
      return cellOf(key)(i)
    },
    row: (j) => {
      let r = built.get(j)
      if (!r) {
        const o = shape(view.rows([order[j]])[0])
        r = { ...o, gene: displayMap[o.uniqID] ?? '', ...flatConds(o) }
        built.set(j, r)
      }
      return r
    }
  }
}
/** The fields of `all` that carry at least one value in these rows, in `all`'s order. */
export function presentFields<T>(rows: T[], all: MatrixField[]): MatrixField[] {
  return all.filter((f) =>
    rows.some((r) => {
      const v = (r as unknown as Record<string, unknown>)[f.key]
      return v != null && v !== '' && (f.text || Number.isFinite(v as number))
    })
  )
}
