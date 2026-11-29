/** The Clean data result's tables: its long columns, its gene × sample matrix (heat-coloured
 *  on the data palette) and its per-sample QC view — value cells shown plain or to 3 decimals as
 *  the result's logged values read. */
import {
  buildStdMatrix,
  contextOf,
  distinctOf,
  type NumericConds,
  numericOf,
  plainLogOf,
  quantityLabel,
  sampleQc,
  type StandardizeResult,
  tableScaleOf,
  valueUnitOf
} from '../../../engine'
import type { CondUnits } from '../../../graph/config/units'
import { heatStyle, valueRange } from '../../../ui/color/colormap'
import type { Column } from '../../../ui/table/DataTableView'
import { fixed } from '../../../ui/table/dataTableCells'
import { fmtPlain } from '../../../ui/plot/quantityAxis'
import type { PaletteRef } from '../../../ui/color/palettes'
import { makeValueHeat } from './helpers'
import { condColumns, flatConds } from './tableData'

/** A plain value cell (a logged value shown as itself — tableScaleOf): three significant figures,
 *  as the plots' hovers read, so a small fraction isn't 0.000. Missing reads "NaN" (as `fixed`). */
const plainCell = (v: unknown): string => {
  if (v == null || v === '') return 'NaN'
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? fmtPlain(n) : 'NaN'
}
/** A Clean data table's value cells: plain when its logged values are shown so, else 3 decimals. */
const valueCell = (std: StandardizeResult): ((v: unknown) => string) =>
  plainLogOf(std) ? plainCell : fixed(3)

/** stdColumns for a Clean data result, worked out from its context tuples and its rep column —
 *  no row built. */
export function stdColumnsOf(
  std: StandardizeResult,
  numeric: NumericConds,
  units?: CondUnits
): Column[] {
  const cols: Column[] = [
    { key: 'uniqID', label: 'uniqID' },
    { key: 'gene', label: 'gene' },
    ...condColumns(contextOf(std).rows, numeric, undefined, units)
  ]
  if ([...distinctOf(std, 'rep')].some((v) => v != null))
    cols.push({ key: 'rep', label: 'rep', align: 'right' })
  cols.push({ key: 'value', label: 'value', align: 'right', format: valueCell(std) })
  return cols
}
/** Pivot the tidy standardized rows into a gene × sample matrix: one row per uniqID, one column
 *  per sample. The samplesheet's sample names aren't retained in the standardized rows, so a
 *  sample is identified (and labelled) by its condition combination + replicate. */
export function standardizeMatrix(
  std: StandardizeResult,
  palette?: PaletteRef
): {
  columns: Column[]
  rows: Record<string, unknown>[]
} {
  // the pivot off the shared sample index (each sample's label made once, no row built)
  const { samples, rows } = buildStdMatrix(std)
  // Global viridis heat scale across every value cell (matches the Heatmap tile's colour map).
  const heat = makeValueHeat(std, palette)
  const columns: Column[] = [
    { key: 'uniqID', label: 'uniqID' },
    { key: 'gene', label: 'gene' },
    ...samples.map((c): Column => ({
      key: c.key,
      label: c.label,
      labelLines: c.lines,
      align: 'right',
      format: valueCell(std),
      cellStyle: heat
    }))
  ]
  return { columns, rows }
}
/** The Clean data table's QC view: one row per sample — its conditions and replicate, then how
 *  many proteins it measured / had imputed / missed, its measured abundances' median and quartiles
 *  (on the plots' scale) and its condition group's median CV. Numbers coloured per column. */
export function sampleQcTable(
  std: StandardizeResult,
  palette: PaletteRef,
  units?: CondUnits
): { columns: Column[]; rows: Record<string, unknown>[] } {
  // as the Clean data table shows its values: plain when they're shown plain (tableScaleOf)
  const scale = tableScaleOf(std)
  const qc = sampleQc(std, scale)
  const rows: Record<string, unknown>[] = qc.map((q) => ({
    ...q.meta,
    ...flatConds(q.meta),
    measured: q.measured,
    imputed: q.imputed,
    missing: q.missing,
    missingPct: q.missingPct,
    median: q.median,
    q1: q.q1,
    q3: q.q3,
    groupCv: q.groupCv
  }))
  const num = (key: string, label: string, digits: number, plain = false): Column => ({
    key,
    label,
    align: 'right',
    format: plain ? plainCell : fixed(digits),
    cellStyle: heatStyle(valueRange(rows.map((r) => r[key] as number | null)), palette)
  })
  const unit = quantityLabel(scale, valueUnitOf(std))
  return {
    columns: [
      ...condColumns(contextOf(std).rows, numericOf(std), undefined, units),
      ...(qc.some((q) => q.meta.rep != null)
        ? [{ key: 'rep', label: 'rep', align: 'right' as const }]
        : []),
      num('measured', 'measured', 0),
      // only when anything was imputed
      ...(qc.some((q) => q.imputed) ? [num('imputed', 'imputed', 0)] : []),
      num('missing', 'missing', 0),
      num('missingPct', 'missing %', 1),
      num('median', `median · ${unit}`, 3, plainLogOf(std)),
      num('q1', `Q1 · ${unit}`, 3, plainLogOf(std)),
      num('q3', `Q3 · ${unit}`, 3, plainLogOf(std)),
      num('groupCv', 'group CV %', 1)
    ],
    rows
  }
}
