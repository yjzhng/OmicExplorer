/**
 * A Contrast's divergence calls: the OLS prediction band's outliers (correlated sides) or the value
 * cutoffs on each axis (independent sides), optionally kept only where a side is itself
 * significant — and redoing those calls from stored rows under new cutoffs (reclassifyContrast),
 * as a threshold drag does, without a re-run.
 */
import { studentTppf } from '../stats/stats'
import type { ConditionKey } from '../types'
import {
  type ContrastResult,
  type ContrastResultRow,
  type ContrastStat,
  cutoffLabel,
  statTails,
  upperOnly,
  valueCutoffs,
  type ValueCutoffs
} from './contrast'

/** Add thrsh/signf/effect via the OLS band's outliers or the linear cutoffs (`cuts`), then (when
 *  `driverMask`) keep a divergent call only where a side is itself significant. */
export function addGaussianOutliers(
  rows: ContrastResultRow[],
  ctxCols: ConditionKey[],
  method: 'ols' | 'cutoff',
  driverMask = true,
  stat: ContrastStat = {},
  cuts: ValueCutoffs = valueCutoffs(stat, undefined, undefined)
): void {
  const { confUp, confDown } = statTails(stat)
  const pct = (c: number): string => `${Math.round(c * 1e5) / 1e3}%`
  // The label carries the cutoffs (per tail when they differ): the scatter guide parses it to
  // draw the matching boundary.
  const identity = method === 'ols' && stat.model === 'identity'
  const label =
    method === 'ols'
      ? `${identity ? 'identity' : 'ols'} prediction, ${pct(confUp)}${confDown !== confUp ? `/${pct(confDown)}` : ''}`
      : cutoffLabel(cuts)
  for (const r of rows) r.thrsh = label

  if (method === 'cutoff') {
    // Linear cutoff: each axis on its own, as a volcano's lines — beyond a tail's value is called
    // that way (up above, down below). Significance passes AT its cutoff (a Compare's stat ≥
    // statMin); every other feature, past it (a fold change outside (fcLow, fcHigh)).
    const geq = upperOnly(rows.find((r) => r.featureId)?.featureId)
    const side = (v: number, up: number | null, down: number | null): 'up' | 'down' | null =>
      up != null && (geq ? v >= up : v > up)
        ? 'up'
        : down != null && (geq ? v <= down : v < down)
          ? 'down'
          : null
    for (const r of rows) {
      if (r.FC1 == null || r.FC2 == null) continue
      const d1 = side(r.FC1, cuts.aUp, cuts.aDown)
      const d2 = side(r.FC2, cuts.bUp, cuts.bDown)
      r.signf = !!(d1 || d2)
      r.effect = d1 || d2 ? `${d1 ?? '—'}, ${d2 ?? '—'}` : 'none'
    }
  }

  // OLS: per comparison + context columns
  const groups = new Map<string, ContrastResultRow[]>()
  if (method === 'ols')
    for (const r of rows) {
      const k = [
        r.comparison,
        ...ctxCols.map((c) => String((r as unknown as Record<string, unknown>)[c]))
      ].join('¦')
      let arr = groups.get(k)
      if (!arr) {
        arr = []
        groups.set(k, arr)
      }
      arr.push(r)
    }

  for (const grp of groups.values()) {
    const valid = grp.filter((r) => r.FC1 != null && r.FC2 != null)
    const n = valid.length
    if (n < 3) continue
    const fc1 = valid.map((r) => r.FC1 as number)
    const fc2 = valid.map((r) => r.FC2 as number)

    if (identity) {
      // Identity: FC1 = FC2 + ε — the band centred on y = x, nothing fitted, so each gene's
      // residual is FC1 − FC2 and the spread their RMS about the line (n degrees of freedom).
      const resid = fc1.map((v, i) => v - fc2[i])
      const s = Math.sqrt(resid.reduce((acc, e) => acc + e * e, 0) / n)
      if (s === 0) continue
      const tUp = studentTppf(1 - confUp, n)
      const tDown = studentTppf(1 - confDown, n)
      valid.forEach((r, i) => {
        const signf = resid[i] > 0 ? resid[i] > tUp * s : -resid[i] > tDown * s
        r.signf = signf
        r.effect = signf ? (resid[i] > 0 ? 'up' : 'down') : 'none'
      })
    } else {
      // OLS: FC1 = β0 + β1·FC2 + ε  (x = FC2, y = FC1); 99% prediction band.
      const x = fc2
      const y = fc1
      const xMean = mean(x)
      const yMean = mean(y)
      const Sxx = x.reduce((s, xi) => s + (xi - xMean) ** 2, 0)
      if (Sxx === 0) continue
      const beta1 = x.reduce((s, xi, i) => s + (xi - xMean) * (y[i] - yMean), 0) / Sxx
      const beta0 = yMean - beta1 * xMean
      const resid = x.map((xi, i) => y[i] - (beta0 + beta1 * xi))
      const s = Math.sqrt(resid.reduce((acc, e) => acc + e * e, 0) / (n - 2))
      if (s === 0) continue
      // Two-sided critical t per tail: t.ppf(1 − (1−conf)/2, n−2). Above the line uses the up
      // tail's confidence, below it the down tail's.
      const tUp = studentTppf(1 - confUp, n - 2)
      const tDown = studentTppf(1 - confDown, n - 2)
      valid.forEach((r, i) => {
        const lever = s * Math.sqrt(1 + 1 / n + (x[i] - xMean) ** 2 / Sxx)
        const signf = resid[i] > 0 ? resid[i] > tUp * lever : -resid[i] > tDown * lever
        r.signf = signf
        // The direction follows the model: above the fitted line (A higher than the fit predicts
        // from B) is up, below it down — the side of the band the gene broke out of. (omicViz
        // takes the sign of FC1 − FC2, the side of y = x, which disagrees with the band wherever
        // the fit runs off the diagonal.)
        r.effect = signf ? (resid[i] > 0 ? 'up' : 'down') : 'none'
      })
    }
  }

  // mask: keep signf only if at least one side is itself norm-significant. Skipped when the sides
  // carry no per-side significance (abundance / Standardize pairs), where the band is the only call.
  if (driverMask) {
    for (const r of rows) {
      r.signf = r.signf && (r.signf1 || r.signf2)
      if (!r.signf) r.effect = 'none'
    }
  }
}

/** Redo a Contrast's divergence calls under new cutoffs, from its stored rows — the per-side values
 *  and calls don't depend on them, so no re-run (as a Compare re-classifies on a threshold drag).
 *  Each feature's rows are called apart, as the run calls them. Null for a result that didn't keep
 *  how it was called (`classify`): that one needs a re-run. */
export function reclassifyContrast(
  ctr: ContrastResult,
  relationship: 'correlated' | 'independent' | undefined,
  stat: ContrastStat
): ContrastResult | null {
  if (!ctr.classify) return null
  const { ctxConds, driverMask, cutoffDefaults } = ctr.classify
  const method = relationship === 'independent' ? 'cutoff' : 'ols'
  const rows = ctr.rows.map((r) => ({ ...r, signf: false, effect: 'none' }))
  const byFeature = new Map<string, ContrastResultRow[]>()
  for (const r of rows) {
    const k = r.featureId ?? ''
    let arr = byFeature.get(k)
    if (!arr) byFeature.set(k, (arr = []))
    arr.push(r)
  }
  for (const part of byFeature.values()) {
    const f = part[0].featureId
    const cuts = valueCutoffs(stat, f, cutoffDefaults?.[f ?? 'value'])
    addGaussianOutliers(part, ctxConds, method, driverMask, stat, cuts)
  }
  return { ...ctr, rows }
}

function mean(a: number[]): number {
  return a.reduce((s, v) => s + v, 0) / a.length
}
