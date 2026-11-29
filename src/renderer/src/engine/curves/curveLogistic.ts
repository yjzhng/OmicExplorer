/**
 * The 4-parameter log-logistic and its least-squares fit, as CurveCurator sets it up (models.py):
 * the parameter limits, the curve and where to draw it, the starting guesses, and bounded
 * Levenberg–Marquardt refinement on ratios (fitLogistic) or on log₂ residuals (fitLogisticLog2).
 * The F-test built on these fits is in curveFit.ts.
 */

/** CurveCurator's global limits (models.py). */
export const PEC50_DELTA = 2 // pEC50 may lie this many log₁₀ units beyond the tested doses
const SLOPE_LIMITS: [number, number] = [0.01, 10]
const Y_LIMITS: [number, number] = [1e-4, 1e6]
/** The same plateau limits for a fit on log₂ ratios. */
export const Y_LIMITS_LOG2: [number, number] = [Math.log2(Y_LIMITS[0]), Math.log2(Y_LIMITS[1])]
/** The fit's starting slopes ('standard' speed): flat, unit and steep. */
const START_SLOPES = [SLOPE_LIMITS[0], 1, SLOPE_LIMITS[1]]
const LN10 = Math.LN10

/** pec50 = −log₁₀ EC50; front = plateau at low dose (x → −∞), back = at high dose. */
export interface LogisticParams {
  pec50: number
  slope: number
  front: number
  back: number
}
export type Vec = [number, number, number, number]
export const toVec = (p: LogisticParams): Vec => [p.pec50, p.slope, p.front, p.back]
const fromVec = (v: Vec): LogisticParams => ({ pec50: v[0], slope: v[1], front: v[2], back: v[3] })

/** The low-dose share w of the curve at x: 1 at x = −∞ (front), 0 at +∞ (back). Written as a
 *  logistic in the exponent so it neither overflows nor turns NaN at the control's −∞. */
function lowShare(x: number, pec50: number, slope: number): number {
  if (x === -Infinity) return 1
  const u = slope * (x + pec50) * LN10
  return u > 0 ? Math.exp(-u) / (1 + Math.exp(-u)) : 1 / (1 + Math.exp(u))
}

/** The 4-parameter log-logistic: (front − back) / (1 + 10^(slope·(x + pec50))) + back — in
 *  CurveCurator's own arithmetic, so exact ties between starting guesses break the same way. At
 *  the control (x = −∞) the power is 0 (front); where it overflows, ∞ (back). */
export function logistic(x: number, p: LogisticParams): number {
  return (p.front - p.back) / (1 + 10 ** (p.slope * (x + p.pec50))) + p.back
}

/** A curve with its TEST's parameters — the ratio fit's (CurveFit.ratioFit) — for what's measured
 *  on the ratio scale it was tested on (residuals, lack of fit, the decoys' noise). An older
 *  result, whose parameters are the ratio fit's, as it is. */
export function testFitOf<T extends LogisticParams & { ratioFit?: LogisticParams }>(c: T): T {
  return c.ratioFit ? { ...c, ...c.ratioFit } : c
}

/** The fit's value at its control: the front plateau (the control at −∞, CurveCurator's), or the
 *  curve at its first point when the control is one (a matched baseline: `baseX`). */
export const controlFit = (c: LogisticParams & { baseX?: number }): number =>
  c.baseX != null ? logistic(c.baseX, c) : c.front

/** Log-doses to draw a fitted curve at, over [xMin, xMax]: `base` evenly spaced, then each span
 *  split in half while the curve still bends inside it — so a steep turn gets as many points as it
 *  needs to look smooth and a flat stretch none extra (thousands of background curves stay cheap).
 *  A span bends when the curve's log₂ value at its quarter points strays from the straight chord
 *  by more than `tol`: a fraction of the curve's own rise, floored. Quarter points, not the
 *  midpoint: a turn centred on the midpoint meets the chord there exactly and would pass. */
export function curveSampleX(
  p: LogisticParams & { xMin: number; xMax: number },
  base = 25,
  maxDepth = 7
): number[] {
  const { xMin, xMax } = p
  const f = (lx: number): number => Math.log2(logistic(lx, p))
  if (!(xMax > xMin) || base < 2) return [xMin, xMax]
  const rise = Math.abs(f(xMax) - f(xMin))
  const tol = Math.max(0.004, rise * 0.002)
  const out: number[] = [xMin]
  const split = (a: number, fa: number, b: number, fb: number, depth: number): void => {
    const q1 = a + (b - a) / 4
    const q3 = a + ((b - a) * 3) / 4
    const bent =
      depth < maxDepth &&
      (Math.abs(f(q1) - (fa * 3 + fb) / 4) > tol || Math.abs(f(q3) - (fa + fb * 3) / 4) > tol)
    if (bent) {
      const m = (a + b) / 2
      const fm = f(m)
      split(a, fa, m, fm, depth + 1)
      split(m, fm, b, fb, depth + 1)
    } else out.push(b)
  }
  let a = xMin
  let fa = f(a)
  for (let i = 1; i < base; i++) {
    const b = xMin + ((xMax - xMin) * i) / (base - 1)
    const fb = f(b)
    split(a, fa, b, fb, 0)
    a = b
    fa = fb
  }
  return out
}

/** ∂f/∂(pec50, slope, front, back) at x — CurveCurator's `jacobian_matrix`, with its NaN → 0 at
 *  the control (x = −∞, where only the front plateau matters). */
export function gradient(x: number, v: Vec): Vec {
  const [pec50, slope, front, back] = v
  const w = lowShare(x, pec50, slope)
  if (!Number.isFinite(x)) return [0, 0, w, 1 - w]
  const dw = -w * (1 - w) * LN10 // ∂w/∂(slope·(x + pec50))
  return [(front - back) * dw * slope, (front - back) * dw * (x + pec50), w, 1 - w]
}

export function sse(xs: number[], ys: number[], v: Vec): number {
  return sse4(xs, ys, v[0], v[1], v[2], v[3])
}

/** `logistic` on bare parameters (pec50, slope, front, back) — the same arithmetic, without an
 *  object per call. The fit's hot loops call it tens of millions of times. */
function logistic4(x: number, pec50: number, slope: number, front: number, back: number): number {
  return (front - back) / (1 + 10 ** (slope * (x + pec50))) + back
}
/** `sse` on bare parameters (see logistic4). */
function sse4(xs: number[], ys: number[], p0: number, p1: number, p2: number, p3: number): number {
  let s = 0
  for (let i = 0; i < xs.length; i++) {
    const r = ys[i] - logistic4(xs[i], p0, p1, p2, p3)
    s += r * r
  }
  return s
}

export interface Bounds {
  lo: Vec
  hi: Vec
}
/** CurveCurator's `set_boundaries`: pEC50 within the tested doses ± PEC50_DELTA (from the treated
 *  doses only — the control's −∞ is not a dose), slope and plateaus within the global limits
 *  (`yLimits`: CurveCurator's ratio limits unless given). */
export function boundsFor(doseX: number[], yLimits: [number, number] = Y_LIMITS): Bounds {
  let lo = Infinity
  let hi = -Infinity
  for (const x of doseX) {
    lo = Math.min(lo, -x)
    hi = Math.max(hi, -x)
  }
  return {
    lo: [lo - PEC50_DELTA, SLOPE_LIMITS[0], yLimits[0], yLimits[0]],
    hi: [hi + PEC50_DELTA, SLOPE_LIMITS[1], yLimits[1], yLimits[1]]
  }
}
const clampVec = (v: Vec, b: Bounds): Vec =>
  v.map((x, i) => Math.min(b.hi[i], Math.max(b.lo[i], x))) as Vec

export const mean = (a: number[]): number => a.reduce((s, x) => s + x, 0) / a.length
export function median(a: number[]): number {
  const s = [...a].sort((p, q) => p - q)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

/** CurveCurator's `alternative_guesses` (x ascending, the control first at −∞): a flat null guess,
 *  then a step between every pair of neighbouring doses (front = mean of the points before it, back
 *  = mean of those after), plus one step beyond each end. All at the steepest slope, clipped. */
export function startGuesses(xs: number[], ys: number[], b: Bounds): Vec[] {
  const s = SLOPE_LIMITS[1]
  const yMean = mean(ys)
  const n = xs.length
  const out: Vec[] = []
  const add = (logEc50: number, front: number, back: number): void => {
    out.push(clampVec([-logEc50, s, front, back], b))
  }
  add(median(xs), yMean, yMean)
  add(xs[0] - (xs[1] - xs[0]) / 2, 1, yMean)
  add(xs[1] - (xs[2] - xs[1]) / 2, ys[0], mean(ys.slice(1)))
  for (let k = 2; k < n; k++) add((xs[k - 1] + xs[k]) / 2, mean(ys.slice(0, k)), mean(ys.slice(k)))
  add(xs[n - 1] + (xs[n - 1] - xs[n - 2]) / 2, yMean, 1)
  return out
}

/** Solve the 4×4 system A·d = g (Gaussian elimination, partial pivoting), over the free indices
 *  only (the rest of d stays 0). False when singular. Allocation-free: `A` is row-major 4×4, the
 *  answer goes into `d`, and `M` holds the m working rows (each m + 1 wide). */
function solve(
  A: Float64Array,
  g: Float64Array,
  free: Int32Array,
  m: number,
  d: Float64Array,
  M: Float64Array[]
): boolean {
  for (let r = 0; r < m; r++) {
    const row = M[r]
    const fr = free[r]
    for (let j = 0; j < m; j++) row[j] = A[fr * 4 + free[j]]
    row[m] = g[fr]
  }
  for (let c = 0; c < m; c++) {
    let piv = c
    for (let r = c + 1; r < m; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r
    if (!(Math.abs(M[piv][c]) > 1e-300)) return false
    const tmp = M[c]
    M[c] = M[piv]
    M[piv] = tmp
    const Mc = M[c]
    for (let r = c + 1; r < m; r++) {
      const Mr = M[r]
      const f = Mr[c] / Mc[c]
      for (let k = c; k <= m; k++) Mr[k] -= f * Mc[k]
    }
  }
  d[0] = 0
  d[1] = 0
  d[2] = 0
  d[3] = 0
  for (let r = m - 1; r >= 0; r--) {
    const Mr = M[r]
    let s = Mr[m]
    for (let k = r + 1; k < m; k++) s -= Mr[k] * d[free[k]]
    d[free[r]] = s / Mr[r]
  }
  return true
}

const clampTo = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x))

/** Bounded Levenberg–Marquardt least squares from `start`. A parameter pinned at a bound with the
 *  gradient pushing it further out is held there for the step (a simple active set), so the rest
 *  can still move. Returns the refined parameters and their SSE.
 *
 *  Written on scalars and preallocated buffers (it runs ~10⁵ times per curve-fit comparison), in
 *  exactly the floating-point operations and order of the straightforward version — so its
 *  results are bit-identical to it. */
function refine(xs: number[], ys: number[], start: Vec, b: Bounds): { v: Vec; cost: number } {
  const lo = b.lo
  const hi = b.hi
  let v0 = clampTo(start[0], lo[0], hi[0])
  let v1 = clampTo(start[1], lo[1], hi[1])
  let v2 = clampTo(start[2], lo[2], hi[2])
  let v3 = clampTo(start[3], lo[3], hi[3])
  let cost = sse4(xs, ys, v0, v1, v2, v3)
  let lambda = 1e-3
  const A = new Float64Array(16)
  const D = new Float64Array(16)
  const g = new Float64Array(4)
  const d = new Float64Array(4)
  const free = new Int32Array(4)
  const M = [new Float64Array(5), new Float64Array(5), new Float64Array(5), new Float64Array(5)]
  const n = xs.length
  for (let iter = 0; iter < 200 && cost > 0; iter++) {
    // Normal equations: A = JᵀJ, g = Jᵀr (r = y − f).
    A.fill(0)
    g.fill(0)
    const fb = v2 - v3
    for (let i = 0; i < n; i++) {
      const x = xs[i]
      // the gradient (see `gradient`)
      const w = lowShare(x, v0, v1)
      let J0 = 0
      let J1 = 0
      const J2 = w
      const J3 = 1 - w
      if (Number.isFinite(x)) {
        const dw = -w * (1 - w) * LN10
        J0 = fb * dw * v1
        J1 = fb * dw * (x + v0)
      }
      const r = ys[i] - logistic4(x, v0, v1, v2, v3)
      g[0] += J0 * r
      A[0] += J0 * J0
      A[1] += J0 * J1
      A[2] += J0 * J2
      A[3] += J0 * J3
      g[1] += J1 * r
      A[4] += J1 * J0
      A[5] += J1 * J1
      A[6] += J1 * J2
      A[7] += J1 * J3
      g[2] += J2 * r
      A[8] += J2 * J0
      A[9] += J2 * J1
      A[10] += J2 * J2
      A[11] += J2 * J3
      g[3] += J3 * r
      A[12] += J3 * J0
      A[13] += J3 * J1
      A[14] += J3 * J2
      A[15] += J3 * J3
    }
    let m = 0
    if (!((v0 <= lo[0] && g[0] < 0) || (v0 >= hi[0] && g[0] > 0))) free[m++] = 0
    if (!((v1 <= lo[1] && g[1] < 0) || (v1 >= hi[1] && g[1] > 0))) free[m++] = 1
    if (!((v2 <= lo[2] && g[2] < 0) || (v2 >= hi[2] && g[2] > 0))) free[m++] = 2
    if (!((v3 <= lo[3] && g[3] < 0) || (v3 >= hi[3] && g[3] > 0))) free[m++] = 3
    if (m === 0) break
    let improved = false
    while (lambda < 1e12) {
      for (let k = 0; k < 16; k++) {
        const x = A[k]
        D[k] = k % 5 === 0 ? x + lambda * (x + 1e-9) : x
      }
      if (solve(D, g, free, m, d, M)) {
        const n0 = clampTo(v0 + d[0], lo[0], hi[0])
        const n1 = clampTo(v1 + d[1], lo[1], hi[1])
        const n2 = clampTo(v2 + d[2], lo[2], hi[2])
        const n3 = clampTo(v3 + d[3], lo[3], hi[3])
        const nextCost = sse4(xs, ys, n0, n1, n2, n3)
        if (nextCost < cost) {
          const gain = cost - nextCost
          v0 = n0
          v1 = n1
          v2 = n2
          v3 = n3
          cost = nextCost
          lambda = Math.max(lambda / 10, 1e-12)
          improved = gain > 1e-14 + 1e-12 * cost
          break
        }
      }
      lambda *= 10
    }
    if (!improved) break
  }
  return { v: [v0, v1, v2, v3], cost }
}

/** CurveCurator's 'standard' OLS fit: the starting guess with the lowest SSE, refined from each
 *  of the three starting slopes; the lowest-SSE result wins. `doseX` sets the pEC50 bounds,
 *  `yLimits` the plateaus' (see boundsFor); `pec50Max` caps pEC50 further (the midpoint may not lie
 *  below −pec50Max on x); `front` fixes the low plateau. */
export function fitLogistic(
  xs: number[],
  ys: number[],
  doseX: number[],
  opts: { yLimits?: [number, number]; pec50Max?: number; front?: number } = {}
): LogisticParams {
  const b = boundsFor(doseX, opts.yLimits)
  if (opts.pec50Max != null) b.hi[0] = Math.max(b.lo[0], Math.min(b.hi[0], opts.pec50Max))
  if (opts.front != null) b.lo[2] = b.hi[2] = opts.front
  const guesses = startGuesses(xs, ys, b)
  let best: Vec = guesses[0]
  let bestCost = Infinity
  for (const guess of guesses) {
    const c = sse(xs, ys, guess)
    if (c <= bestCost) [best, bestCost] = [guess, c]
  }
  let fit = { v: best, cost: Infinity }
  for (const slope of START_SLOPES) {
    const r = refine(xs, ys, [best[0], slope, best[2], best[3]], b)
    if (r.cost < fit.cost) fit = r
  }
  return fromVec(fit.v)
}

/** Σ (log₂ y − log₂ f)² — the description fit's cost (see fitLogisticLog2). Infinity where the
 *  curve isn't positive there. */
function sseLog2(xs: number[], ly: number[], v: Vec): number {
  let s = 0
  for (let i = 0; i < xs.length; i++) {
    const f = logistic4(xs[i], v[0], v[1], v[2], v[3])
    if (!(f > 0)) return Infinity
    const r = ly[i] - Math.log2(f)
    s += r * r
  }
  return s
}

/** Bounded Levenberg–Marquardt on log₂ residuals (refine's, with r = log₂ y − log₂ f and the
 *  gradient through the log: J / (f·ln 2)). */
function refineLog2(xs: number[], ly: number[], start: Vec, b: Bounds): { v: Vec; cost: number } {
  let v = clampVec(start, b)
  let cost = sseLog2(xs, ly, v)
  if (!Number.isFinite(cost)) return { v, cost }
  let lambda = 1e-3
  const free = new Int32Array(4)
  const d = new Float64Array(4)
  const M = [new Float64Array(5), new Float64Array(5), new Float64Array(5), new Float64Array(5)]
  for (let iter = 0; iter < 200 && cost > 0; iter++) {
    const A = new Float64Array(16)
    const g = new Float64Array(4)
    for (let i = 0; i < xs.length; i++) {
      const f = logistic4(xs[i], v[0], v[1], v[2], v[3])
      const J = gradient(xs[i], v)
      const k = 1 / (f * Math.LN2)
      const r = ly[i] - Math.log2(f)
      for (let a = 0; a < 4; a++) {
        g[a] += J[a] * k * r
        for (let c = 0; c < 4; c++) A[a * 4 + c] += J[a] * k * J[c] * k
      }
    }
    let m = 0
    for (let a = 0; a < 4; a++)
      if (!((v[a] <= b.lo[a] && g[a] < 0) || (v[a] >= b.hi[a] && g[a] > 0))) free[m++] = a
    if (m === 0) break
    let improved = false
    while (lambda < 1e12) {
      const D = A.map((x, k) => (k % 5 === 0 ? x + lambda * (x + 1e-9) : x))
      if (solve(D, g, free, m, d, M)) {
        const next = clampVec([v[0] + d[0], v[1] + d[1], v[2] + d[2], v[3] + d[3]], b)
        const nextCost = sseLog2(xs, ly, next)
        if (nextCost < cost) {
          const gain = cost - nextCost
          v = next
          cost = nextCost
          lambda = Math.max(lambda / 10, 1e-12)
          improved = gain > 1e-14 + 1e-12 * cost
          break
        }
      }
      lambda *= 10
    }
    if (!improved) break
  }
  return { v, cost }
}

/**
 * The 4PL that describes a curve as it's read — on log₂ ratios: the same model, bounds and
 * parameters (plateaus still ratios) as fitLogistic, its least squares taken on log₂ y. A ratio fit
 * weighs a response by its size, so where the curve drops near 0 the high-dose points barely count
 * (0.002 against 0.0001 is a residual of 0.002) and the bottom plateau drifts to its limit — four
 * log₂ units below the points it should sit on. From the ratio fit (`from`) and the best of the
 * usual starting guesses; the lower log₂ cost wins. Points at or below 0 can't be logged and are
 * left out; null with 4 or fewer left.
 */
export function fitLogisticLog2(
  xs: number[],
  ys: number[],
  doseX: number[],
  from: LogisticParams,
  opts: { pec50Max?: number } = {}
): LogisticParams | null {
  const b = boundsFor(doseX)
  if (opts.pec50Max != null) b.hi[0] = Math.max(b.lo[0], Math.min(b.hi[0], opts.pec50Max))
  const px: number[] = []
  const py: number[] = []
  for (let i = 0; i < xs.length; i++)
    if (ys[i] > 0) {
      px.push(xs[i])
      py.push(ys[i])
    }
  if (px.length <= 4) return null
  const ly = py.map(Math.log2)
  let best: Vec | null = null
  let bestCost = Infinity
  for (const guess of startGuesses(px, py, b)) {
    const c = sseLog2(px, ly, guess)
    if (c <= bestCost) [best, bestCost] = [guess, c]
  }
  let fit = refineLog2(px, ly, toVec(from), b)
  if (best) {
    const r = refineLog2(px, ly, [best[0], 1, best[2], best[3]], b)
    if (r.cost < fit.cost) fit = r
  }
  return Number.isFinite(fit.cost) ? fromVec(fit.v) : null
}
