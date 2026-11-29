/**
 * Dose–response curve fitting: CurveCurator's recalibrated F-test (Bayer et al., Nat Commun 2023;
 * github.com/kusterlab/curve_curator, `models.py` + `quantification.fit_model`). Each curve is a
 * 4-parameter log-logistic fit of the response RATIO to the control over log₁₀ dose, tested
 * against a flat null (the mean) with an F statistic whose distribution was recalibrated by
 * simulation — a non-linear fit does not follow the textbook F(k − 1, n − k).
 *
 * Ported as CurveCurator runs it by default: OLS, the 'standard' speed (the best of its starting
 * guesses, refined from three slopes), no interpolation points, fold change from the lowest to the
 * highest dose. The control enters as ONE point, ratio 1 at x = −∞ (its replicates go into the
 * ratio's denominator, not the fit). Only the local optimiser differs: SciPy's L-BFGS-B there,
 * bounded Levenberg–Marquardt here — both refine the same starts to the same least-squares minimum.
 */
import { betai, studentTppf } from '../stats/stats'
import {
  fitLogistic,
  fitLogisticLog2,
  gradient,
  logistic,
  type LogisticParams,
  mean,
  sse,
  testFitOf,
  toVec,
  type Vec
} from './curveLogistic'

/** The recalibrated F distribution's location (CurveCurator's default `loc`). */
export const F_LOC = 0.12

/** Invert a symmetric 4×4 matrix by Gauss–Jordan with partial pivoting; null when singular. */
function invert4(m: number[][]): number[][] | null {
  const a = m.map((row, i) => [...row, ...[0, 1, 2, 3].map((j) => (i === j ? 1 : 0))])
  for (let c = 0; c < 4; c++) {
    let piv = c
    for (let r = c + 1; r < 4; r++) if (Math.abs(a[r][c]) > Math.abs(a[piv][c])) piv = r
    if (!(Math.abs(a[piv][c]) > 1e-12)) return null
    ;[a[c], a[piv]] = [a[piv], a[c]]
    const d = a[c][c]
    for (let j = 0; j < 8; j++) a[c][j] /= d
    for (let r = 0; r < 4; r++) {
      if (r === c) continue
      const f = a[r][c]
      if (f !== 0) for (let j = 0; j < 8; j++) a[r][j] -= f * a[c][j]
    }
  }
  return a.map((row) => row.slice(4))
}

/**
 * A fitted curve's pointwise confidence band — where the TRUE curve plausibly lies at each dose —
 * by the standard non-linear least-squares approximation: the parameters' covariance is
 * s²·(JᵀJ)⁻¹ (J the model's gradient at the fit's points, s² = SSE / (n − 4)), the curve's
 * standard error at x is √(gᵀ·Cov·g) with g the gradient there, and the band is ± the two-sided
 * t-quantile (n − 4 df) times it. The fit's own points: the control as one point, ratio 1 at
 * −∞, plus every measured ratio (`doseX` log₁₀ doses, `ratios`) — as fitCurve fits them.
 *
 * Returned on the plot's log₂ scale by the delta method (se / (f·ln 2)), so it stays defined
 * where the ratio's band would cross 0. A curve described on log₂ ratios (`ratioFit` set — see
 * CurveFit) has its band worked out on that scale throughout: log₂ residuals, the gradient
 * through the log. Null when it can't be estimated: four or fewer points, a singular JᵀJ (a
 * parameter the data don't constrain), or a non-positive fitted ratio.
 */
export function curveBand(
  p: LogisticParams & { ratioFit?: LogisticParams },
  doseX: number[],
  ratios: number[],
  at: number[],
  level = 0.95
): { mid: number[]; lo: number[]; hi: number[] } | null {
  const log = !!p.ratioFit
  const xs = [-Infinity]
  const ys = [1]
  for (let i = 0; i < doseX.length; i++)
    if (Number.isFinite(doseX[i]) && Number.isFinite(ratios[i]) && (!log || ratios[i] > 0)) {
      xs.push(doseX[i])
      ys.push(ratios[i])
    }
  const n = xs.length
  const df = n - 4
  if (df <= 0) return null
  const v = toVec(p)
  // the model's gradient at x — on log₂ for a log₂ description (÷ f·ln 2)
  const grad = (x: number): Vec | null => {
    const g = gradient(x, v)
    if (!log) return g
    const f = logistic(x, p)
    if (!(f > 0)) return null
    const k = 1 / (f * Math.LN2)
    return [g[0] * k, g[1] * k, g[2] * k, g[3] * k]
  }
  const jtj = [0, 1, 2, 3].map(() => [0, 0, 0, 0])
  let ss = 0
  for (let i = 0; i < n; i++) {
    const g = grad(xs[i])
    if (!g) return null
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) jtj[r][c] += g[r] * g[c]
    const e = log ? Math.log2(ys[i]) - Math.log2(logistic(xs[i], p)) : ys[i] - logistic(xs[i], p)
    ss += e * e
  }
  const inv = invert4(jtj)
  if (!inv) return null
  const s2 = ss / df
  const t = studentTppf(1 - level, df)
  if (!Number.isFinite(t)) return null
  const mid: number[] = []
  const lo: number[] = []
  const hi: number[] = []
  for (const x of at) {
    const f = logistic(x, p)
    if (!(f > 0)) return null
    const g = grad(x)!
    let q = 0
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) q += g[r] * inv[r][c] * g[c]
    const se = t * Math.sqrt(Math.max(0, s2 * q))
    const half = log ? se : se / (f * Math.LN2)
    const m = Math.log2(f)
    mid.push(m)
    lo.push(m - half)
    hi.push(m + half)
  }
  return { mid, lo, hi }
}

/**
 * A curve's M0 — the flat null, its mean ratio — on the plot's log₂ scale, with that mean's
 * two-sided confidence half-width (t on n − 1 df; the delta method onto log₂). From the m0 / m0SE
 * kept with the fit, else rebuilt from its kept points (the control: ratio 1). Null when neither is
 * there; `half` is Infinity with a single point.
 */
export function curveM0(
  c: { m0?: number; m0SE?: number; n: number; y?: number[] },
  level = 0.95
): { mid: number; half: number } | null {
  let mean = c.m0
  let se = c.m0SE
  let n = c.n
  if (mean == null || se == null) {
    if (!c.y) return null
    const ys = [1, ...c.y.filter(Number.isFinite)]
    n = ys.length
    mean = ys.reduce((s, y) => s + y, 0) / n
    const m = mean
    se = n > 1 ? Math.sqrt(ys.reduce((s, y) => s + (y - m) ** 2, 0) / (n - 1) / n) : Infinity
  }
  if (!(mean > 0)) return null
  const t = n > 1 ? studentTppf(1 - level, n - 1) : Infinity
  return { mid: Math.log2(mean), half: (t * se) / (mean * Math.LN2) }
}

/** The recalibrated degrees of freedom for the 4-parameter fit on n points (control included):
 *  dfn = 5, dfd = (0.8 − 1/((n − 4)⁴/n + 4))·(n − 2.5) — CurveCurator's `get_dofs(optimized)`. */
export function curveDofs(n: number): { dfn: number; dfd: number } {
  return { dfn: 5, dfd: (0.8 - 1 / ((n - 4) ** 4 / n + 4)) * (n - 2.5) }
}

/** P(F > f) for an F(dfn, dfd) distribution shifted by `loc` (scipy's `f.sf(f, dfn, dfd, loc)`). */
export function fSurvival(f: number, dfn: number, dfd: number, loc = 0): number {
  const x = f - loc
  if (!(x > 0)) return 1
  if (!Number.isFinite(x)) return 0
  return betai(dfd / 2, dfn / 2, dfd / (dfd + dfn * x))
}

/** Curves are described (4PL) up to this q, so a stricter or looser call made later — the
 *  threshold follows without a re-run — still finds its called curves described. Read by the
 *  response surface method's description, and by a 4PL curve's when it describes responders only
 *  (there the q is BH over the run's raw p, fixed at run time). */
export const DESCRIBE_Q = 0.25

/** Whether a 4PL curve's description (EC50, slope, plateaus) is meant to be read: every curve's
 *  is, unless its run described responders only and it isn't one (`described: false`). Its test
 *  stands either way. */
export const curveDescribed = (c: { described?: false }): boolean => c.described !== false

/** One fitted curve and its test. `xMin`/`xMax` are the tested log₁₀ doses' range. */
export interface CurveFit extends LogisticParams {
  /** The parameters (and fold change) are the curve's DESCRIPTION: the 4PL fitted on log₂ ratios
   *  (fitLogisticLog2), as it's drawn and read. The TEST — F, its p-value, R², RMSE, the lack of
   *  fit, M0 — is CurveCurator's, on the ratio fit, whose parameters are these. Absent on results
   *  run before the two were split (their parameters are the ratio fit's). */
  ratioFit?: LogisticParams
  /** curve fold change, log₂: the described ratio at the highest dose over that at the lowest */
  log2FC: number
  /** CurveCurator's recalibrated F statistic and its p-value */
  f: number
  pVal: number
  /** R² of the fit (0 when no better than the flat line) */
  r2: number
  /** root-mean-square residual of the fit over its points (control included) — absent on results
   *  run before it was kept */
  rmse?: number
  /** points in the fit, the control's included */
  n: number
  /** the lack-of-fit test (curveLackOfFit): its F and p-value — absent where the doses have no
   *  replicates to estimate pure error from, or on results run before it was kept */
  lofF?: number
  lofP?: number
  xMin: number
  xMax: number
  /** M0, the flat null the F-test compares against: the mean ratio of the fit's points (control
   *  included), and that mean's standard error — absent on results run before they were kept */
  m0?: number
  m0SE?: number
  /** where the control sits on x when it is the curve's own first point (a matched baseline: t₀,
   *  the lowest temperature); absent = at −∞, CurveCurator's control */
  baseX?: number
}

/**
 * Fit and test one curve — CurveCurator's `fit_model`. `doseX` are the treated points' positions
 * (log₁₀ dose, or a linear axis's level in steps) and `ratios` their response relative to the
 * control's mean (both may hold replicates, in any order; non-finite ratios are dropped). The
 * control is added as one point, ratio 1 — at −∞ against one reference (CurveCurator's), or at
 * `x0` when it is the curve's own first point (a matched baseline), the midpoint then held at or
 * after it. Null when 4 or fewer points remain — the fit has 4 parameters.
 */
export function fitCurve(
  doseX: number[],
  ratios: number[],
  grid?: number[],
  x0 = -Infinity,
  /** the control among the levels (a baseline picked above the lowest: dose 100) — its ratio 1 a
   *  point like the rest, the midpoint anywhere */
  among = false
): CurveFit | null {
  const pts: Array<[number, number]> = []
  for (let i = 0; i < doseX.length; i++)
    if (Number.isFinite(doseX[i]) && Number.isFinite(ratios[i])) pts.push([doseX[i], ratios[i]])
  pts.sort((a, b) => a[0] - b[0])
  const xs = [x0, ...pts.map((p) => p[0])]
  const ys = [1, ...pts.map((p) => p[1])]
  const real = Number.isFinite(x0)
  const n = xs.length
  if (n <= 4) return null
  const dx = xs.slice(1)
  // CurveCurator's interpolation (`interpolation = true`): the fit — both models — also sees the
  // grid's points within the curve's measured range, each read off the straight line between the
  // neighbouring measured ratios; the test, R² and fold change stay on the real points alone.
  const fitPts = grid?.length ? withInterpolation(xs, ys, pts, grid) : { x: xs, y: ys }
  const cap = real && !among ? { pec50Max: -x0 } : undefined
  const p = fitLogistic(fitPts.x, fitPts.y, dx, cap)
  const v = toVec(p)

  // Null model: the flat line fitted to the same points as the curve — the mean of every point
  // (control included), the grid's too when interpolating; both SSEs on the real points, nudged as
  // CurveCurator does so a perfect fit doesn't divide by zero.
  const level = mean(fitPts.y)
  const yMean = mean(ys)
  const sst = ys.reduce((s, y) => s + (y - yMean) ** 2, 0)
  const m0 = ys.reduce((s, y) => s + (y - level) ** 2, 0) + 1e-20
  const m1 = sse(xs, ys, v) + 1e-20
  const k = 4
  const f = Math.max(0, ((m0 - m1) / m1) * (n / k))
  const { dfn, dfd } = curveDofs(n)
  const r2 = Math.max(0, 1 - (m1 - 1e-20 + 1e-10) / (sst + 1e-10))
  const xMin = dx[0]
  const xMax = dx[dx.length - 1]
  const lof = curveLackOfFit(dx, ys.slice(1), p, x0)
  // The description: the same 4PL on log₂ ratios (the ratio fit's where that can't be had).
  const desc = fitLogisticLog2(fitPts.x, fitPts.y, dx, p, cap) ?? p
  return {
    ...desc,
    ratioFit: p,
    ...(real ? { baseX: x0 } : null),
    ...(lof ? { lofF: lof.f, lofP: lof.p } : null),
    log2FC: Math.log2(logistic(xMax, desc)) - Math.log2(logistic(xMin, desc)),
    f,
    pVal: fSurvival(f, dfn, dfd, F_LOC),
    r2,
    rmse: Math.sqrt(Math.max(0, m1 - 1e-20) / n),
    n,
    xMin,
    xMax,
    m0: level,
    m0SE: Math.sqrt(sst / (n - 1) / n)
  }
}

/**
 * The lack-of-fit test of a fitted curve: does the 4PL describe the dose means, given how much the
 * replicates scatter about them? The fit's residual sum of squares (on its real points, the
 * control — ratio 1 at −∞ — included, as the F-test's) splits into pure error (each replicate
 * about its dose's mean) and lack of fit (the rest); F = (SS_lof / (c − 4)) / (SS_pe / (n − c)) over
 * c dose groups and n points, against F(c − 4, n − c). Undefined without both degrees of freedom —
 * no replicates, or 4 or fewer doses. `doseX` / `ratios` are the treated points (log₁₀ dose, ratio
 * to the control).
 */
export function curveLackOfFit(
  doseX: number[],
  ratios: number[],
  p: LogisticParams,
  x0 = -Infinity
): { f: number; p: number } | undefined {
  const groups = new Map<number, number[]>()
  // the control: ratio 1 at −∞ (the front), or at its own x on a matched baseline
  let sseAll = (1 - (Number.isFinite(x0) ? logistic(x0, p) : p.front)) ** 2
  let n = 1
  for (let i = 0; i < doseX.length; i++) {
    const x = doseX[i]
    const y = ratios[i]
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue
    sseAll += (y - logistic(x, p)) ** 2
    n++
    const g = groups.get(x)
    if (g) g.push(y)
    else groups.set(x, [y])
  }
  const c = groups.size + 1
  const dfLof = c - 4
  const dfPe = n - c
  if (dfLof < 1 || dfPe < 1) return undefined
  let ssPe = 0
  for (const ys of groups.values()) {
    const m = mean(ys)
    for (const y of ys) ssPe += (y - m) ** 2
  }
  const ssLof = Math.max(0, sseAll - ssPe)
  if (!(ssPe > 0)) return undefined
  const f = ssLof / dfLof / (ssPe / dfPe)
  return { f, p: fSurvival(f, dfLof, dfPe) }
}

/** Whether a curve has (or can be given, from its kept points) a lack-of-fit test. */
export function curveHasLof(
  c: LogisticParams & { lofF?: number; x?: number[]; y?: number[]; ratioFit?: LogisticParams }
): boolean {
  return c.lofF != null || (!!c.x && !!c.y && curveLackOfFit(c.x, c.y, testFitOf(c)) != null)
}

/** The interpolation grid: the tested positions (log₁₀ dose, or log time) with ONE midpoint in
 *  every gap between neighbours, whatever its width — so each gap weighs the same in the fit, on any
 *  dilution series. (CurveCurator's own `build_interpolation_points` keeps halving gaps wider than
 *  half a 10/3-fold step instead: 0, 1 or 3 points a gap depending on the series.) */
export function interpolationGrid(doseX: number[]): number[] {
  const x = [...new Set(doseX.filter(Number.isFinite))].sort((a, b) => a - b)
  const mid = x.slice(1).map((v, i) => (x[i] + v) / 2)
  return [...x, ...mid].sort((a, b) => a - b)
}

/** The fit's points with CurveCurator's interpolation: the real ones (control first) plus the
 *  grid's (interpolatedPoints). */
function withInterpolation(
  xs: number[],
  ys: number[],
  pts: Array<[number, number]>,
  grid: number[]
): { x: number[]; y: number[] } {
  const extra = interpolatedPoints(
    pts.map((p) => p[0]),
    pts.map((p) => p[1]),
    grid
  )
  return { x: [...xs, ...extra.x], y: [...ys, ...extra.y] }
}

/** CurveCurator's interpolation points for one line of measurements (x along one axis, y the
 *  responses): every grid point within the measured x, its y read off the straight line between
 *  the measured values either side (replicates at an x averaged). Fit-only helpers — added to a
 *  fit's points, never to what it is scored on. Empty with fewer than two measured x. */
export function interpolatedPoints(
  px: number[],
  py: number[],
  grid: number[]
): { x: number[]; y: number[] } {
  const byX = new Map<number, number[]>()
  px.forEach((x, i) => {
    if (!Number.isFinite(x) || !Number.isFinite(py[i])) return
    const a = byX.get(x)
    if (a) a.push(py[i])
    else byX.set(x, [py[i]])
  })
  const ux = [...byX.keys()].sort((a, b) => a - b)
  if (ux.length < 2) return { x: [], y: [] }
  const uy = ux.map((x) => mean(byX.get(x)!))
  const at = (v: number): number => {
    let k = 0
    while (k < ux.length - 2 && ux[k + 1] < v) k++
    return uy[k] + ((uy[k + 1] - uy[k]) * (v - ux[k])) / (ux[k + 1] - ux[k])
  }
  const inside = grid.filter((v) => v >= ux[0] && v <= ux[ux.length - 1])
  return { x: inside, y: inside.map(at) }
}
