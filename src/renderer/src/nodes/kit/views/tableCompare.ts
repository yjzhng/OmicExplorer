/** A Compare result's tables: the long table's columns (adapted to the analysis — two-way terms,
 *  curve fits, response surfaces), its cell rows and cached table data, and the gene ×
 *  comparison matrix (COMPARE_FIELDS, the tabular twin of the log₂FC heatmap). */
import {
  type CompareResultRow,
  condsIn,
  contextOf,
  type ContextRow,
  contextRowAt,
  ctxValue,
  curveHasLof,
  curveIsFlat,
  curveMetrics,
  isInteractionRow,
  isSlopeRow,
  nestedCol,
  nestedPresent,
  type NumericConds,
  responseMetrics,
  rowsAt,
  rowView,
  someNested,
  type ThresholdConfig
} from '../../../engine'
import { holderTable } from '../../../engine/columns/lazyRows'
import type { CondUnits } from '../../../graph/config/units'
import type { CompareConfig, EffectLabels } from '../../../graph/config/compare'
import type { Column } from '../../../ui/table/DataTableView'
import { fixed } from '../../../ui/table/dataTableCells'
import type { PaletteRef } from '../../../ui/color/palettes'
import type { PivotSource } from './common'
import { ctxLabel, ctxLines, effectName, sig3 } from './helpers'
import type { CompareTableData, MatrixField } from './tables'
import { condColumns, pivotOver } from './tableData'

/** Columns for a comparison table, adapted to which conditions the rows carry
 *  and to the analysis (two-way's log2FC is an interaction term). */
export function compareColumns(
  rows: CompareResultRow[],
  analysis: CompareConfig['analysis'],
  labels: EffectLabels,
  statType: 'pP' | 'pQ',
  numeric: NumericConds,
  threshold?: ThresholdConfig,
  doseUnit?: string,
  units?: CondUnits
): Column[] {
  const cols: Column[] = [
    { key: 'uniqID', label: 'uniqID' },
    { key: 'gene', label: 'gene' }
  ]
  // Always the comparison, one Compare or several: a row says what it compares ("drugA | DMSO";
  // a curve fit, what each curve is against), and every table has the same columns — downloads
  // too (export/tables.ts), so they line up when combined.
  cols.push({ key: 'comparison', label: 'comparison' })
  cols.push(...condColumns(rows, numeric, undefined, units))
  // The response surface method (a Curve fit with detection model Spline): its own columns below.
  const response = analysis === 'curve_fit' && rows.some((r) => r.rs)
  // A two-way ANOVA's term rows: their unsigned effect size in its own column, beside the 2×2s'
  // interaction (see the table's cell rows).
  const terms = rows.some((r) => r.term)
  cols.push({
    key: 'log2FC',
    label:
      analysis === 'anova' && rows.some(isSlopeRow)
        ? 'slope'
        : analysis === 'anova' && rows.some(isInteractionRow)
          ? 'interaction'
          : response
            ? 'peak log₂FC'
            : analysis === 'curve_fit'
              ? 'curve log₂FC'
              : 'log₂FC',
    align: 'right',
    format: fixed(3)
  })
  if (terms)
    cols.push({ key: 'effectSize', label: 'effect size', align: 'right', format: fixed(3) })
  // a two-way ANOVA's F-test, every row's (a 2×2's: F = t²)
  if (rows.some((r) => r.ftest))
    cols.push({ key: 'F', label: 'F', align: 'right', format: sig3 }, { key: 'df', label: 'df' })
  // Its description (4PL on log₂: plateaus are log₂ vs the control), how much of the spline's fit
  // that explains (the shape QC), and its moderated F — a surface has the F only.
  if (response)
    cols.push(
      { key: 'pEC50', label: 'pEC50', align: 'right', format: fixed(3) },
      {
        key: 'EC50',
        label: doseUnit ? `EC50 (${doseUnit})` : 'EC50',
        align: 'right',
        format: sig3
      },
      { key: 'slope', label: 'slope', align: 'right', format: fixed(2) },
      { key: 'front', label: 'front (log₂)', align: 'right', format: fixed(3) },
      { key: 'back', label: 'back (log₂)', align: 'right', format: fixed(3) },
      { key: 'R2', label: 'R²', align: 'right', format: fixed(3) },
      { key: 'shape_ratio', label: 'shape ratio', align: 'right', format: fixed(2) },
      { key: 'shape_QC', label: 'shape QC' },
      { key: 'F', label: 'F', align: 'right', format: sig3 },
      // a 4PL surface under CurveCurator's threshold: its relevance score and target–decoy q
      ...(threshold?.type === 'curvecurator' && rows.some((r) => r.rs?.cc)
        ? [{ key: 'relevance', label: 'relevance', align: 'right' as const, format: fixed(3) }]
        : []),
      ...(rows.some((r) => r.rs?.cc?.q != null)
        ? [{ key: 'q_decoy', label: 'q (decoy)', align: 'right' as const, format: sig3 }]
        : []),
      // testing response changes: what kind of change, and its sizes
      ...(rows.some((r) => r.rs?.shift)
        ? [
            { key: 'change', label: 'change' },
            { key: 'drift', label: 'drift (log₂)', align: 'right' as const, format: fixed(3) },
            { key: 'shape', label: 'shape (log₂)', align: 'right' as const, format: fixed(3) },
            {
              key: 'mid_shift',
              label: 'Δ midpoint',
              align: 'right' as const,
              format: sig3
            },
            {
              key: 'plateau_shift',
              label: 'Δ plateau (log₂)',
              align: 'right' as const,
              format: fixed(3)
            }
          ]
        : [])
    )
  // A curve fit's own parameters and test, as CurveCurator's results table lists them: potency
  // (pEC50 = −log₁₀ EC50, both in the dose's units), the slope and plateaus (ratios to the
  // control), the fit's quality, and the F test.
  if (analysis === 'curve_fit' && !response)
    cols.push(
      { key: 'pEC50', label: 'pEC50', align: 'right', format: fixed(3) },
      {
        key: 'EC50',
        label: doseUnit ? `EC50 (${doseUnit})` : 'EC50',
        align: 'right',
        format: sig3
      },
      { key: 'slope', label: 'slope', align: 'right', format: fixed(2) },
      { key: 'front', label: 'front', align: 'right', format: sig3 },
      { key: 'back', label: 'back', align: 'right', format: sig3 },
      { key: 'R2', label: 'R²', align: 'right', format: fixed(3) },
      ...(rows.some((r) => r.curve?.rmse != null)
        ? [{ key: 'RMSE', label: 'RMSE', align: 'right' as const, format: sig3 }]
        : []),
      { key: 'points', label: 'points', align: 'right' },
      { key: 'F', label: 'F', align: 'right', format: sig3 },
      // The lack-of-fit test, where the doses have replicates to estimate pure error from.
      ...(rows.some((r) => r.curve && curveHasLof(r.curve))
        ? [
            { key: 'F_lof', label: 'lack-of-fit F', align: 'right' as const, format: sig3 },
            {
              key: 'pP_lof',
              label: 'lack-of-fit −log₁₀ P',
              align: 'right' as const,
              format: fixed(3)
            }
          ]
        : []),
      // CurveCurator's relevance score (only under its threshold, whose FC limit and α it uses).
      ...(threshold?.type === 'curvecurator'
        ? [{ key: 'relevance', label: 'relevance', align: 'right' as const, format: fixed(3) }]
        : []),
      // CurveCurator's target–decoy q (only under its relevance threshold).
      ...(rows.some((r) => r.curve?.q != null)
        ? [{ key: 'q_decoy', label: 'q (decoy)', align: 'right' as const, format: sig3 }]
        : [])
    )
  cols.push(
    // Only the significance column that drives the calls (the Compare's P/Q switch).
    {
      key: statType,
      label: statType === 'pQ' ? '−log₁₀ Q-value' : '−log₁₀ P-value',
      align: 'right',
      format: fixed(3)
    },
    { key: 'signf', label: 'signf' },
    { key: 'effect', label: 'effect', format: effectName(labels) },
    // A curve fit's final model: the 4PL, or M0 (flat) where its F-test doesn't reject flat.
    ...(rows.some((r) => r.model) ? [{ key: 'model', label: 'model' }] : [])
  )
  return cols
}
/** Cell choices for the comparison matrix (log2FC first — the heatmap's field). */
export const COMPARE_FIELDS: MatrixField[] = [
  { key: 'log2FC', label: 'log₂FC' },
  // a two-way ANOVA term's unsigned effect size (its rows carry no log₂FC in the table)
  { key: 'effectSize', label: 'effect size' },
  { key: 'pP', label: '−log₁₀ P-value' },
  { key: 'pQ', label: '−log₁₀ Q-value' },
  { key: 'mean1', label: 'mean1' },
  { key: 'mean2', label: 'mean2' },
  // a curve fit's own (see curveMetrics)
  { key: 'pEC50', label: 'pEC50' },
  { key: 'R2', label: 'R²' },
  { key: 'relevance', label: 'relevance' },
  { key: 'q_decoy', label: 'q (decoy)' },
  // a two-way ANOVA term's F-test
  { key: 'F', label: 'F' },
  { key: 'effect', label: 'effect', text: true }
]
/** The compare fields with mean1/mean2 named for the groups they average: a comparison labelled
 *  "A | B" averages A in mean1 and B in mean2, so each reads as its comparisons' side ("clpP",
 *  or "clpP, dnaK" over several). Falls back to mean1/mean2 where a label isn't "A | B" (two-way,
 *  curve fits), there are too many to list, or the two names would collide. */
export function namedMeanFields(rows: CompareResultRow[]): MatrixField[] {
  const comparisons = [...new Set(rows.map((r) => r.comparison))]
  const sides = comparisons.map((c) => c.split(' | '))
  if (!sides.length || sides.some((s) => s.length !== 2)) return COMPARE_FIELDS
  const side = (i: number): string | null => {
    const names = [...new Set(sides.map((s) => s[i]))]
    return names.length <= 3 ? names.join(', ') : null
  }
  const m1 = side(0)
  const m2 = side(1)
  const taken = new Set(COMPARE_FIELDS.map((f) => f.label))
  if (!m1 || !m2 || m1 === m2 || taken.has(m1) || taken.has(m2)) return COMPARE_FIELDS
  return COMPARE_FIELDS.map((f) =>
    f.key === 'mean1' ? { ...f, label: m1 } : f.key === 'mean2' ? { ...f, label: m2 } : f
  )
}
/** Pivot a comparison result into a gene × comparison-column matrix — the tabular twin of the
 *  log₂FC heatmap. Columns are keyed exactly as the Fc heatmap keys them (comparison label + the
 *  context conditions the comparison doesn't consume), so the two line up; the cell field is the
 *  matrix view's "Show" choice. */
export function compareMatrix(
  rows: CompareResultRow[],
  displayMap: Record<string, string>,
  field: MatrixField,
  palettes: { fc: PaletteRef; data: PaletteRef }
): { columns: Column[]; rows: Record<string, unknown>[] } {
  return compareMatrixOver(
    rows,
    {
      n: rows.length,
      uid: (i) => rows[i].uniqID,
      ctx: (i) => rows[i],
      value: (i) => (rows[i] as unknown as Record<string, unknown>)[field.key]
    },
    displayMap,
    field,
    palettes
  )
}
/** compareMatrix over a pivot source: the column dims worked out from `ctxRows` (the result's
 *  context tuples, or its rows), the cells read off the source. */
export function compareMatrixOver(
  ctxRows: readonly ContextRow[],
  src: PivotSource<ContextRow>,
  displayMap: Record<string, string>,
  field: MatrixField,
  palettes: { fc: PaletteRef; data: PaletteRef }
): { columns: Column[]; rows: Record<string, unknown>[] } {
  const rows = ctxRows as ContextRow[]
  const consumed = new Set<string>()
  for (const r of rows) for (const p of String(r.cmp_cond).split(':')) if (p) consumed.add(p)
  const ctxDims = condsIn(rows).filter(
    (c) => !consumed.has(c) && rows.some((r) => ctxValue(r, c) != null && ctxValue(r, c) !== '')
  )
  return pivotOver(
    src,
    displayMap,
    field,
    (r) => [r.comparison, ...ctxDims.map((c) => ctxLabel(c, ctxValue(r, c)))].join(' · '),
    undefined,
    (r) => [{ key: 'comparison', value: r.comparison ?? '' }, ...ctxLines(r, ctxDims)],
    palettes,
    (r) => r.term != null
  )
}
/** by result — or, for a plain one, by its rows array (the readers hold it: see partKey) */
export const compareTables = new WeakMap<object, CompareTableData | null>()
export function compareTableData(
  cmp: { rows: readonly CompareResultRow[] },
  analysis: CompareConfig['analysis']
): CompareTableData | null {
  if (analysis === 'curve_fit') return null
  const at: object = holderTable(cmp) ? cmp : cmp.rows
  if (compareTables.has(at)) return compareTables.get(at)!
  let out: CompareTableData | null = null
  if (!someNested(cmp, 'curve', 'axis', (on) => on) && !someNested(cmp, 'rs', 'axis', (on) => on)) {
    const ix = contextOf(cmp)
    const view = rowView(cmp)
    const all = contextRowAt(ix)
    const hasF = nestedPresent(cmp, 'ftest')
    const [F, df1, df2] = ['F', 'df1', 'df2'].map((k) => nestedCol(cmp, 'ftest', k))
    const term = view.col('term')
    const fc = view.col('log2FC')
    const slope = view.col('slope')
    const model = view.col('model')
    const cells = new Map<string, (i: number) => unknown>()
    const cell = (key: string): ((i: number) => unknown) => {
      let read = cells.get(key)
      if (!read) {
        const own = view.col(key)
        read =
          key === 'F'
            ? (i) => (hasF(i) ? F(i) : own(i))
            : key === 'df'
              ? (i) => (hasF(i) ? `${df1(i)}, ${Math.round(df2(i) as number)}` : own(i))
              : key === 'log2FC'
                ? (i) => (hasF(i) && term(i) ? null : own(i))
                : key === 'effectSize'
                  ? (i) => (hasF(i) && term(i) ? fc(i) : own(i))
                  : own
        cells.set(key, read)
      }
      return read
    }
    const ctxNo = new Map(ix.rows.map((c, k) => [c, k]))
    const seen = new Map<string, number>()
    for (let i = 0; i < view.n; i++) {
      const k = `${ctxNo.get(all[i])}|${slope(i) != null}|${hasF(i)}|${!!model(i)}`
      if (!seen.has(k)) seen.set(k, i)
    }
    out = {
      view,
      ctx: ix.rows,
      ctxAt: (i) => all[i],
      cell,
      reps: rowsAt(
        cmp,
        [...seen.values()].sort((a, b) => a - b)
      )
    }
  }
  compareTables.set(at, out)
  return out
}
/** A Compare row as its table shows it: a curve fit's metrics alongside (pEC50, relevance…), a
 *  response fit's, or a two-way ANOVA row's F-test and df — and a term's effect size in its own
 *  column (not a fold change). */
export function compareCellRow(
  r: CompareResultRow,
  threshold: ThresholdConfig | undefined,
  doseScale: number
): CompareResultRow {
  return r.curve
    ? ({
        ...r,
        ...curveMetrics(
          r.log2FC,
          r.curve,
          threshold,
          doseScale,
          // a flat curve has no midpoint: no potency (the plots can force it to 0)
          curveIsFlat(r, threshold) ? 'na' : undefined
        )
      } as CompareResultRow)
    : r.rs
      ? ({ ...r, ...responseMetrics(r, doseScale, threshold) } as CompareResultRow)
      : r.ftest
        ? ({
            ...r,
            ...(r.term ? { log2FC: null, effectSize: r.log2FC } : null),
            F: r.ftest.F,
            df: `${r.ftest.df1}, ${Math.round(r.ftest.df2)}`
          } as CompareResultRow)
        : r
}
