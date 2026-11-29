/**
 * What the Curve fit window's Preview says will run: the table — a row per curve (or surface), its
 * conditions, the levels it spans and where it starts — and the model in formula notation, each
 * axis's detector shape over its own x.
 */
import {
  compareSlices,
  type CompareInput,
  type ComparePreview,
  type ConditionKey,
  condLabel,
  type NumericConds,
  type StandardRow
} from '../../../engine'
import { cv, valuesOf } from '../../../graph/models/compareModel'
import { fitOf, SHAPE_LABEL } from '../../../graph/models/axisFits'
import { type CurveModelOut, type CurveState, scaleOf } from '../../../graph/models/curveModel'

/** The preview table, alike in every mode: a row per curve (or surface) — its conditions, the
 *  levels it spans, and where it starts. */
export function curveTableOf(
  preview: ComparePreview | null,
  input: CompareInput,
  m: CurveModelOut,
  used: Set<StandardRow>,
  numeric: NumericConds
): { columns: string[]; rows: string[][] } | null {
  if (!preview || preview.groups === 0) return null
  const span = (g: StandardRow[], c: ConditionKey): string => {
    const vs = valuesOf(g, c, numeric).filter((v) => Number(v) > 0)
    return vs.length ? `${vs.length} (${vs[0]}–${vs[vs.length - 1]})` : '—'
  }
  const startOf = (d: StandardRow[]): string =>
    [m.refAx, ...(m.partner ? [m.partner] : [])]
      .map((c) => `${condLabel(c)} ${valuesOf(d, c, numeric).join(', ')}`)
      .join(' · ')
  if (m.surface) {
    const groups = new Map<string, StandardRow[]>()
    for (const r of used) {
      const k = m.ctxConds.map((c) => cv(r, c) ?? '').join('\u0001')
      const g = groups.get(k)
      if (g) g.push(r)
      else groups.set(k, [r])
    }
    return {
      columns: [
        ...m.ctxConds.map(condLabel),
        `${condLabel('dose')}s`,
        `${condLabel('time')}s`,
        'starts from'
      ],
      rows: [...groups.values()].map((g) => [
        ...m.ctxConds.map((c) => valuesOf(g, c, numeric).join(', ')),
        span(g, 'dose'),
        span(g, 'time'),
        m.pin.dose ? `${condLabel('dose')} ${m.pin.dose[0]}, each ${condLabel('time')}` : ''
      ])
    }
  }
  // one row per curve, by its context conditions (time beside a dose axis among them)
  const facets = m.ctxConds
  const rowsOut = compareSlices(input)
    .slices.filter((sl) => sl.denSlice.length && sl.grp.some((r) => used.has(r)))
    .map((sl) => [
      ...facets.map((c) => valuesOf(sl.grp, c, numeric).join(', ')),
      span(sl.grp, m.refAx),
      startOf(sl.denSlice)
    ])
  return {
    columns: [...facets.map(condLabel), `${condLabel(m.refAx)}s`, 'starts from'],
    rows: rowsOut
  }
}

/** What runs, in one line: each axis's detector shape over its own x (log₁₀ where its scale is
 *  log). `detects` are the axes' detector shapes, for the formula's functions and note. */
export function curveFormulaOf(
  m: CurveModelOut,
  state: CurveState,
  custom: boolean,
  numeric: NumericConds
): { formula: string; detects: ReturnType<typeof fitOf>['detect'][] } {
  const detects = m.axisConds.map(
    (_, i) => fitOf(custom ? state.fits : undefined, m.axisConds, i, state.detection).detect
  )
  const xName = (a: ConditionKey): string =>
    `${scaleOf(valuesOf(m.rows, a, numeric), state.scales?.[a]).scale === 'log' ? 'log₁₀ ' : ''}${condLabel(a)}`
  const formula = !m.surface
    ? `log₂ ratio ~ ${SHAPE_LABEL[detects[0]]}(${xName(m.refAx)})`
    : detects.includes('4pl')
      ? `log₂ ratio ~ A · ${m.axisConds.map((a, i) => `${SHAPE_LABEL[detects[i]]}(${xName(a)})`).join(' · ')}`
      : `log₂ ratio ~ ${m.axisConds.map((a, i) => `${SHAPE_LABEL[detects[i]]}(${xName(a)})`).join(' ⊗ ')}`
  return { formula, detects }
}
