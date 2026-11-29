/**
 * A response-surface row's metrics for tables and exports (responseMetrics, in RESPONSE_METRICS'
 * order): its fit's description and test, and for a surface the kind and size of its change and
 * how far its slices' midpoints and plateaus moved.
 */
import type { CompareResultRow, ResponseFit } from '../types'
import { relevanceScore } from './curveRelevance'
import type { ThresholdConfig } from '../stats/stats'

/** The keys responseMetrics returns, in table order. */
export const RESPONSE_METRICS = [
  'pEC50',
  'EC50',
  'slope',
  'front',
  'back',
  'R2',
  'shape_ratio',
  'shape_QC',
  'F',
  'relevance',
  'q_decoy',
  'change',
  'drift',
  'shape',
  'mid_shift',
  'plateau_shift'
] as const

/** A surface tested for response changes: what kind of change (drift, shape or both), its sizes
 *  (log₂), and — where the slices are described by the 4PL — how a slice's curve moved from the base
 *  slice's: the largest shift of its midpoint (response axis units: ΔTm in TPP) and of its far
 *  plateau (log₂: in TPP, more — or less — protein left soluble at the top temperatures, which is
 *  how a stabilisation often shows rather than as a midpoint shift). */
function shiftMetrics(
  rs: ResponseFit
): Partial<Record<'change' | 'drift' | 'shape' | 'mid_shift' | 'plateau_shift', number | string>> {
  const sh = rs.shift
  if (!sh) return {}
  const d = rs.surface
  // the slices along the response axis: per level of the compared one
  const slices = d ? (sh.response === rs.pair?.[1] ? d.byDose : d.byTime) : []
  const ok = slices.filter((s) => Number.isFinite(s.mid)).sort((a, b) => a.at - b.at)
  // the largest change of a parameter from the base slice's, signed
  const largest = (of: (s: (typeof ok)[number]) => number): number => {
    let v = NaN
    for (const s of ok.slice(1)) {
      const dv = of(s) - of(ok[0])
      if (Number.isFinite(dv) && !(Math.abs(dv) <= Math.abs(v))) v = dv
    }
    return v
  }
  const label = { drift: 'drift', shape: 'shape change', both: 'drift + shape' }[sh.kind]
  return {
    change: label,
    drift: sh.drift,
    shape: sh.shape,
    mid_shift: largest((s) => s.mid),
    plateau_shift: largest((s) => s.back)
  }
}

/**
 * A response surface method row's metrics for tables and exports: its moderated F, and for a
 * described one-axis curve its 4PL — potency (EC50 in the axis's units; on a log axis also pEC50 =
 * −log₁₀ of it, in molar given a molar unit's scale — on a linear one EC50 only), slope, plateaus (log₂ vs the control), R² and how much of the
 * spline's fit it explains (shape ratio; shape_QC "low" when below the cut-off). A surface's
 * description is per time slice, so it has the F only. A 4PL surface adds, under CurveCurator's
 * threshold, its relevance score and target–decoy q (as curveMetrics for a 4PL curve).
 */
export function responseMetrics(
  r: CompareResultRow,
  doseScale = 1,
  t?: ThresholdConfig
): Partial<Record<(typeof RESPONSE_METRICS)[number], number | string>> {
  const rs = r.rs
  if (!rs) return {}
  const cc = rs.cc
  let relevance: number | undefined
  if (cc && t?.type === 'curvecurator' && r.log2FC != null && Number.isFinite(r.log2FC)) {
    const a = t.ccCallBy === 'fdr' ? cc.ccAlpha : 10 ** -t.statMin
    const lim = r.log2FC < 0 ? -t.fcLow : t.fcHigh
    if (a != null) relevance = relevanceScore(r.log2FC, cc.f, cc.n, lim, a)
  }
  const ccCols = cc ? { relevance, q_decoy: cc.q } : null
  const d = rs.desc
  if (!d) return { F: rs.F, ...ccCols, ...shiftMetrics(rs) }
  // On a log axis the potency is pEC50 (molar where the unit is), on a linear one EC50 in its units.
  // a line has no potency: its slope (per step on a linear axis, per log₁₀ unit on a log one) and
  // its change at the last level
  if (d.model === 'linear')
    return {
      slope: d.slope,
      back: d.back,
      R2: d.r2,
      shape_ratio: d.shapeRatio,
      shape_QC: d.lowShape ? 'low' : 'ok',
      F: rs.F,
      ...ccCols
    }
  return {
    ...(rs.scale === 'linear' ? null : { pEC50: d.mid > 0 ? -Math.log10(d.mid * doseScale) : NaN }),
    EC50: d.mid,
    slope: d.slope,
    front: d.front,
    back: d.back,
    R2: d.r2,
    shape_ratio: d.shapeRatio,
    shape_QC: d.lowShape ? 'low' : 'ok',
    F: rs.F,
    ...ccCols
  }
}
