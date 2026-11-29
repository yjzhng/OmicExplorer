/**
 * A fitted curve's numbers for tables, exports and the fit checks: its metrics as CurveCurator's
 * results table lists them (curveMetrics), and its residuals — summarised per sample
 * (curveResidualMad) or flat, one per point (curveResidualPoints).
 */
import { xUnits } from './axisModel'
import type { ThresholdConfig } from '../stats/stats'
import { curveDescribed, type CurveFit, curveLackOfFit } from './curveFit'
import { flatPEC50, type FlatPotency, relevanceScore } from './curveRelevance'
import { controlFit, logistic, type LogisticParams, median, testFitOf } from './curveLogistic'
import { quantile } from './curveFdr'

/** The keys curveMetrics returns, in table order. */
export const CURVE_METRICS = [
  'pEC50',
  'EC50',
  'slope',
  'front',
  'back',
  'R2',
  'RMSE',
  'points',
  'F',
  'F_lof',
  'pP_lof',
  'relevance',
  'q_decoy'
] as const

/**
 * A fitted curve's metrics as CurveCurator's results table lists them, for tables and exports:
 * potency (EC50 in the axis's units; on a log axis also pEC50 = −log₁₀ of it, in molar given a
 * molar unit's scale — on a linear one EC50 only), the slope and plateaus (ratios to the
 * control), the fit's quality (R², RMSE, points incl. the control, the lack-of-fit test's F and
 * −log₁₀ p), the F statistic, and — under
 * CurveCurator's threshold — the relevance score (at the threshold's fold-change limit on the
 * curve's side, and its α: the one the comparison settled on when called by a target FDR) and the
 * target–decoy q.
 */
export function curveMetrics(
  log2FC: number | null | undefined,
  c: Omit<CurveFit, 'log2FC' | 'pVal'> & {
    ccAlpha?: number
    q?: number
    x?: number[]
    y?: number[]
    described?: false
    scale?: 'linear'
    step?: number
  },
  t: ThresholdConfig | undefined,
  /** the dose unit's size in molar (1e-9 for nM), so pEC50 is molar; 1 = in the dose's own units */
  doseScale = 1,
  /** set when the curve is flat (curveIsFlat): its potency read as this says — no EC50, its pEC50
   *  none or 0 — not the midpoint the fit pushed to its bound */
  flat?: FlatPotency
): Record<(typeof CURVE_METRICS)[number], number | undefined> {
  let relevance: number | undefined
  if (t?.type === 'curvecurator' && log2FC != null && Number.isFinite(log2FC)) {
    const a = t.ccCallBy === 'fdr' ? c.ccAlpha : 10 ** -t.statMin
    const lim = log2FC < 0 ? -t.fcLow : t.fcHigh
    if (a != null) relevance = relevanceScore(log2FC, c.f, c.n, lim, a)
  }
  // Kept with newer fits; an older one's from its kept points (the control: ratio 1 at −∞, where
  // the curve sits on its front plateau).
  // (both measured on the ratio fit — the test's)
  const tf = testFitOf(c)
  let rmse = c.rmse
  if (rmse == null && c.x && c.y) {
    let ss = (1 - controlFit(tf)) ** 2
    for (let i = 0; i < c.x.length; i++) ss += (c.y[i] - logistic(c.x[i], tf)) ** 2
    rmse = Math.sqrt(ss / (c.x.length + 1))
  }
  // Kept with newer fits; an older one's from its kept points.
  const lof =
    c.lofF != null && c.lofP != null
      ? { f: c.lofF, p: c.lofP }
      : c.x && c.y
        ? curveLackOfFit(c.x, c.y, tf)
        : undefined
  // an undescribed curve (responders only, not one of them): its test, without its description
  const d = curveDescribed(c)
  // On a log axis the potency is pEC50 (molar where the unit is), on a linear one EC50 in its units.
  const lin = c.scale === 'linear'
  return {
    pEC50: d && !lin ? (flat ? flatPEC50(flat) : c.pec50 - Math.log10(doseScale)) : undefined,
    EC50: d && !flat ? xUnits(c, -c.pec50) : undefined,
    slope: d ? c.slope : undefined,
    front: d ? c.front : undefined,
    back: d ? c.back : undefined,
    R2: c.r2,
    RMSE: rmse,
    points: c.n,
    F: c.f,
    F_lof: lof?.f,
    pP_lof: lof ? -Math.log10(Math.max(lof.p, 1e-300)) : undefined,
    relevance,
    q_decoy: c.q
  }
}

/** One sample's fit residuals across a set of curves (see curveResidualMad). */
export interface DoseMad {
  /** log₁₀ dose; null = the control */
  x: number | null
  /** the sample's replicate at that dose (null = none given, or the dose's replicates pooled) */
  rep: number | null
  /** median |ratio − fitted ratio| over every curve's point from this sample */
  mad: number
  /** the signed residuals' (ratio − fitted ratio) median and quartiles — the sample's bias, and
   *  its spread either side */
  median: number
  q1: number
  q3: number
  /** every signed residual of the sample, and the curve (its `id`) each is from */
  residuals: number[]
  ids: Array<string | undefined>
  /** each residual's replicate (differing only when the replicates are pooled) */
  reps: Array<number | null>
  /** how many points that median is over */
  n: number
}

/**
 * CurveCurator's MAD analysis (quality_control.mad_analysis): for each experiment — a sample, i.e.
 * a dose and replicate — the median absolute residual of its ratios from their own curve's fit,
 * across every curve; on the linear ratio scale and not centred (CurveCurator's exact
 * definition). The control's samples count too: each one's ratio to the control mean against the
 * fit's front plateau (a result without them: the control as one point, ratio 1). A sample
 * standing well above the rest is one where many curves miss their points — an injection,
 * normalisation or sample problem. Curves without their kept points are skipped.
 */
export function curveResidualMad(
  curves: Array<
    LogisticParams & {
      x?: number[]
      y?: number[]
      rep?: Array<number | null>
      cy?: number[]
      crep?: Array<number | null>
      /** the curve's own key (e.g. its gene), carried onto its residuals */
      id?: string
    }
  >,
  /** each dose's replicates pooled into one group (rep null) rather than one per sample */
  pool = false
): DoseMad[] {
  const groups = new Map<
    string,
    {
      x: number | null
      rep: number | null
      v: number[]
      ids: Array<string | undefined>
      reps: Array<number | null>
    }
  >()
  const add = (x: number | null, rep: number | null, r: number, id?: string): void => {
    if (!Number.isFinite(r)) return
    const k = pool ? `${x}` : `${x}|${rep}`
    let g = groups.get(k)
    if (!g) groups.set(k, (g = { x, rep: pool ? null : rep, v: [], ids: [], reps: [] }))
    g.v.push(r)
    g.ids.push(id)
    g.reps.push(rep)
  }
  for (const c of curves) {
    if (!c.x || !c.y) continue
    // residuals from the ratio fit — the test's, on the scale the points are in
    const tf = testFitOf(c)
    const f0 = controlFit(tf)
    if (c.cy) c.cy.forEach((y, i) => add(null, c.crep?.[i] ?? null, y - f0, c.id))
    else add(null, null, 1 - f0, c.id)
    for (let i = 0; i < c.x.length; i++)
      add(c.x[i], c.rep?.[i] ?? null, c.y[i] - logistic(c.x[i], tf), c.id)
  }
  const order = (a: number | null, b: number | null): number =>
    a === b ? 0 : a == null ? -1 : b == null ? 1 : a - b
  return [...groups.values()]
    .sort((a, b) => order(a.x, b.x) || order(a.rep, b.rep))
    .map((g) => {
      const v = [...g.v].sort((a, b) => a - b)
      return {
        x: g.x,
        rep: g.rep,
        mad: median(v.map(Math.abs)),
        median: quantile(v, 0.5),
        q1: quantile(v, 0.25),
        q3: quantile(v, 0.75),
        n: v.length,
        residuals: g.v,
        ids: g.ids,
        reps: g.reps
      }
    })
}

/** Whether a residual check by sample (dose × replicate) can differ from by dose: some curve with
 *  two numbered replicates at one dose, or two in its control. Curves without their kept points
 *  can't say (they're rebuilt with their replicates when drawn), so with none kept: true. */
export function curvesReplicated(
  rows: ReadonlyArray<{
    curve?: { x?: number[]; rep?: Array<number | null>; cy?: number[]; crep?: Array<number | null> }
  }>
): boolean {
  const kept = rows.filter((r) => r.curve?.x)
  if (!kept.length) return true
  // more distinct (dose, replicate) pairs than doses: a dose holds several replicates
  const several = (xs: Array<number | null>, reps: Array<number | null> | undefined): boolean =>
    new Set(xs.map((x, i) => `${x}|${reps?.[i] ?? ''}`)).size > new Set(xs).size
  return kept.some(
    (r) =>
      several(r.curve!.x!, r.curve!.rep) ||
      several(
        (r.curve!.cy ?? []).map(() => null),
        r.curve!.crep
      )
  )
}

/** One residual of a curve's fit, with what the residual checks plot it against. */
export interface ResidualPoint {
  /** the fitted ratio at this point (the front plateau for a control sample) */
  fitted: number
  /** ratio − fitted ratio */
  residual: number
  /** the residual over its curve's residual standard deviation (√(SS / (n − 4)) over its n dosed
   *  points — the four parameters' degrees of freedom) */
  std: number
  /** log₁₀ dose (null = a control sample) and replicate */
  x: number | null
  rep: number | null
  /** the curve's own key (e.g. its gene) */
  id?: string
}

/** Every residual of every curve's fit, flat — for the checks curveResidualMad's per-dose view
 *  can't make: against the fitted value (does the error grow with the signal — the constant-
 *  variance assumption the F-test makes) and their distribution (normal, as the F-test also
 *  assumes). Residuals as curveResidualMad's: the linear ratio scale, the control's samples
 *  against the front plateau. Curves without their kept points are skipped, and so are curves of
 *  four or fewer dosed points (fitted exactly — no residual information). */
export function curveResidualPoints(
  curves: Array<
    LogisticParams & {
      x?: number[]
      y?: number[]
      rep?: Array<number | null>
      cy?: number[]
      crep?: Array<number | null>
      id?: string
    }
  >
): ResidualPoint[] {
  const out: ResidualPoint[] = []
  for (const c of curves) {
    if (!c.x || !c.y) continue
    // Four parameters through four (or fewer) dosed points fit them exactly: residuals of 0 that
    // say nothing about the noise, and would pile on the zero line — such curves are left out.
    const nFit = c.y.filter(Number.isFinite).length
    if (nFit <= 4) continue
    const pts: Omit<ResidualPoint, 'std'>[] = []
    // residuals from the ratio fit — the test's, on the scale the points are in
    const tf = testFitOf(c)
    const f0 = controlFit(tf)
    c.cy?.forEach((y, i) =>
      pts.push({
        fitted: f0,
        residual: y - f0,
        x: null,
        rep: c.crep?.[i] ?? null,
        id: c.id
      })
    )
    for (let i = 0; i < c.x.length; i++) {
      const f = logistic(c.x[i], tf)
      pts.push({ fitted: f, residual: c.y[i] - f, x: c.x[i], rep: c.rep?.[i] ?? null, id: c.id })
    }
    const ok = pts.filter((q) => Number.isFinite(q.residual) && Number.isFinite(q.fitted))
    // The residual SD from the points the curve was fitted to (the dosed ones), on their degrees
    // of freedom; the control's residuals are standardised by it too.
    const dosed = ok.filter((q) => q.x != null)
    const dof = dosed.length - 4
    const sd = dof > 0 ? Math.sqrt(dosed.reduce((s, q) => s + q.residual ** 2, 0) / dof) : NaN
    for (const q of ok) out.push({ ...q, std: sd > 0 ? q.residual / sd : NaN })
  }
  return out
}
