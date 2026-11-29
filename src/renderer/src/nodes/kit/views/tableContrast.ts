/** A Contrast (compare-vs-compare) result's tables: its cached per-feature table data, its long
 *  table's columns, and the gene × matched-context matrix (CONTRAST_FIELDS, FCdiff first). */
import {
  condPresent,
  condsIn,
  contextIndices,
  contextOf,
  type ContextRow,
  contextRowAt,
  type ContrastResultRow,
  ctxValue,
  type NumericConds,
  rowsOfFeatureNamed,
  rowView
} from '../../../engine'
import type { CondUnits } from '../../../graph/config/units'
import type { Column } from '../../../ui/table/DataTableView'
import { fixed } from '../../../ui/table/dataTableCells'
import type { PaletteRef } from '../../../ui/color/palettes'
import { contrastValueName, ctxLabel, ctxLines, valueLabel } from './helpers'
import type { MatrixField, TableData } from './tables'
import { condColumns, pivotOver } from './tableData'

export const contrastTables = new WeakMap<object, Map<string, TableData<ContrastResultRow>>>()
/** A contrast's rows of the feature on the switcher (rowsOfFeatureNamed), for its table — cached
 *  per result and feature, so the table's memos hold across renders. */
export function contrastTableData(
  holder: { rows: readonly ContrastResultRow[] },
  feature: string | undefined
): TableData<ContrastResultRow> {
  let m = contrastTables.get(holder)
  if (!m) contrastTables.set(holder, (m = new Map()))
  const key = feature ?? '\u0000'
  let d = m.get(key)
  if (!d) {
    const ix = contextOf(holder)
    const ctx = rowsOfFeatureNamed(ix.rows as ContrastResultRow[], feature) as ContextRow[]
    const view = rowView(
      holder,
      ctx.length === ix.rows.length ? undefined : contextIndices(ix, ctx)
    )
    const all = contextRowAt(ix)
    d = { view, ctx, ctxAt: (i) => all[view.at(i)] }
    m.set(key, d)
  }
  return d
}
/** Cell choices for the contrast matrix (FCdiff first — the divergence). */
export const CONTRAST_FIELDS: MatrixField[] = [
  { key: 'FCdiff', label: 'FCdiff' },
  { key: 'FC1', label: 'FC1' },
  { key: 'FC2', label: 'FC2' },
  { key: 'Pdiff', label: 'Pdiff' },
  { key: 'P1', label: 'P1' },
  { key: 'P2', label: 'P2' },
  { key: 'Qdiff', label: 'Qdiff' },
  { key: 'Q1', label: 'Q1' },
  { key: 'Q2', label: 'Q2' },
  { key: 'effect', label: 'effect', text: true }
]
/** Columns for a contrast (compare-vs-compare) table. */
export function contrastColumns(
  rows: ContextRow[],
  numeric: NumericConds,
  units?: CondUnits
): Column[] {
  const name = contrastValueName(rows)
  const cols: Column[] = [
    { key: 'uniqID', label: 'uniqID' },
    { key: 'gene', label: 'gene' },
    ...condColumns(rows, numeric, ['cell', 'dose', 'time'], units)
  ]
  cols.push(
    { key: 'FC1', label: valueLabel('FC1', name), align: 'right', format: fixed(3) },
    { key: 'FC2', label: valueLabel('FC2', name), align: 'right', format: fixed(3) },
    { key: 'FCdiff', label: valueLabel('FCdiff', name), align: 'right', format: fixed(3) },
    { key: 'signf1', label: 'signf1' },
    { key: 'signf2', label: 'signf2' },
    { key: 'signf', label: 'signf' },
    { key: 'effect', label: 'effect' }
  )
  return cols
}
/** Pivot contrast rows into a gene × matched-context matrix (cell/cmpd/dose/time tuple, in
 *  numeric-aware order — dose 2.5 < 5 < 10) showing one field per cell: FCdiff by default, or any
 *  other value column (the "Show" choice). With no matched context it's one column. */
export function contrastMatrix(
  data: TableData<ContrastResultRow>,
  displayMap: Record<string, string>,
  field: MatrixField,
  palettes: { fc: PaletteRef; data: PaletteRef }
): { columns: Column[]; rows: Record<string, unknown>[] } {
  // the column dims, from the context tuples; the cells, off the view's columns
  const rows = data.ctx
  const dims = condsIn(rows).filter((c) => condPresent(rows, c))
  // Column label → its raw context tuple, kept for the numeric-aware ordering below.
  const tupleOf = new Map<string, unknown[]>()
  const colOf = (r: ContextRow): string => {
    if (!dims.length) return field.label
    const label = dims.map((c) => ctxLabel(c, ctxValue(r, c) ?? '')).join(' · ')
    if (!tupleOf.has(label))
      tupleOf.set(
        label,
        dims.map((c) => ctxValue(r, c) ?? '')
      )
    return label
  }
  // Numeric-aware, dim-by-dim order like the facet tabs (dose 2.5 < 5 < 10; strings code-point).
  const cmp = (a: unknown, b: unknown): number => {
    const an = Number(a)
    const bn = Number(b)
    if (Number.isFinite(an) && Number.isFinite(bn)) return an - bn
    const sa = String(a)
    const sb = String(b)
    return sa < sb ? -1 : sa > sb ? 1 : 0
  }
  const order = (a: string, b: string): number => {
    const ta = tupleOf.get(a) ?? []
    const tb = tupleOf.get(b) ?? []
    for (let i = 0; i < dims.length; i++) {
      const c = cmp(ta[i], tb[i])
      if (c !== 0) return c
    }
    return 0
  }
  const uid = data.view.col('uniqID')
  return pivotOver(
    {
      n: data.view.n,
      uid: (i) => uid(i) as string,
      ctx: data.ctxAt,
      value: data.view.col(field.key)
    },
    displayMap,
    field,
    colOf,
    order,
    (r) => (dims.length ? ctxLines(r, dims) : [{ key: '', value: field.label }]),
    palettes
  )
}
