/**
 * CurveCurator's target–decoy FDR (data_simulator.py, thresholding.calculate_qvalue): decoy
 * curves simulated from the real curves' noise, fitted like them, and each real curve's q from how
 * many decoys reach its relevance score — applied per comparison group (applyCurveFdr).
 */
import { rng } from '../compare/sam'
import { CC_Q_MIN, type ThresholdConfig } from '../stats/stats'
import { curveDofs, type CurveFit, fitCurve } from './curveFit'
import { logistic } from './curveLogistic'
import {
  type CcTest,
  ccTestOf,
  classifyCompareRow,
  curveCuratorSignificant,
  relevanceScore
} from './curveRelevance'

// ── CurveCurator's target–decoy FDR (data_simulator.py, thresholding.calculate_qvalue) ───────

/** A decoy curve's fit, as far as the relevance score needs it. */
export interface DecoyCurve {
  f: number
  log2FC: number
  n: number
}

/** One real curve's points and fit, for estimating the noise its decoys get. */
export interface TargetCurve {
  /** treated log₁₀ doses and their ratios to the control (control not included) */
  doseX: number[]
  ratios: number[]
  fit: CurveFit
}

/** A real curve's noise: √(SSE / recalibrated dfd) over its points, the control's included
 *  (CurveCurator's `estimate_noise_distribution`). */
function curveNoise(t: TargetCurve): number {
  // the ratio fit's residuals (CurveCurator's), not the log₂ description's
  const p = t.fit.ratioFit ?? t.fit
  let sse = 1 - logistic(-Infinity, p)
  sse *= sse
  t.doseX.forEach((x, i) => {
    if (Number.isFinite(x) && Number.isFinite(t.ratios[i]))
      sse += (t.ratios[i] - logistic(x, p)) ** 2
  })
  return Math.sqrt(sse / curveDofs(t.fit.n).dfd)
}

/** The q-th quantile (linear interpolation, numpy's default). */
export function quantile(sorted: number[], q: number): number {
  const pos = (sorted.length - 1) * q
  const lo = Math.floor(pos)
  const hi = Math.ceil(pos)
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo)
}

/**
 * Decoys for one group of curves — CurveCurator's `simulate_decoys`, one per real curve. Each takes
 * a noise level drawn from the real curves' (trimmed to their 1–99% range), raw values ~N(1, noise)
 * at every treated point (`doseX`, the group's dose layout) and at each of `nControls` control
 * samples (their mean is the ratio's denominator, as for the real curves), redrawn while its spread
 * falls below the noise floor, clipped to [1/1000, 1000]. Then fitted exactly as the real curves.
 */
export function simulateDecoys(
  targets: TargetCurve[],
  doseX: number[],
  nControls: number,
  seed: number
): DecoyCurve[] {
  return decoyFits(decoyInputs(targets, doseX, nControls, seed).map((c) => fitCurve(c.x, c.y)))
}

/** The decoys from their fits (decoyInputs' curves, fitted in order; null = no fit). */
export function decoyFits(fits: Array<CurveFit | null>): DecoyCurve[] {
  const out: DecoyCurve[] = []
  for (const fit of fits) if (fit) out.push({ f: fit.f, log2FC: fit.log2FC, n: fit.n })
  return out
}

/** simulateDecoys' random curves before fitting: one per target, each its treated points' log₁₀
 *  doses and ratios — drawn in order from the one seeded stream, so the fitting (the slow part)
 *  can be shared out (engine/runtime/pool) and still give exactly the same decoys. */
export function decoyInputs(
  targets: TargetCurve[],
  doseX: number[],
  nControls: number,
  seed: number
): Array<{ x: number[]; y: number[] }> {
  const noise = targets
    .map(curveNoise)
    .filter((v) => Number.isFinite(v) && v > 0)
    .sort((a, b) => a - b)
  if (noise.length === 0 || doseX.length === 0) return []
  const lo = quantile(noise, 0.01) / 1.1
  const hi = quantile(noise, 0.99) * 1.1
  const pool = noise.filter((v) => v >= lo && v <= hi)
  const rand = rng(seed)
  const normal = (): number => {
    const u = 1 - rand()
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand())
  }
  const clip = (v: number): number => Math.min(1000, Math.max(1 / 1000, v))
  const nCtrl = Math.max(1, nControls)
  const out: Array<{ x: number[]; y: number[] }> = []
  for (let k = 0; k < targets.length; k++) {
    let sd = pool[Math.floor(rand() * pool.length)]
    let raw: number[]
    for (;;) {
      raw = Array.from({ length: doseX.length + nCtrl }, () => 1 + sd * normal())
      const m = raw.reduce((a, b) => a + b, 0) / raw.length
      const spread = Math.sqrt(raw.reduce((a, b) => a + (b - m) ** 2, 0) / raw.length)
      if (spread > lo) break
      sd *= 1.01 // CurveCurator's guarantee that the loop ends
    }
    raw = raw.map(clip)
    const ctrl = raw.slice(doseX.length).reduce((a, b) => a + b, 0) / nCtrl
    out.push({ x: doseX, y: raw.slice(0, doseX.length).map((v) => v / ctrl) })
  }
  return out
}

/**
 * Target–decoy q-values on the relevance score (CurveCurator's `calculate_qvalue`): real and decoy
 * curves ranked together by score, a decoy ahead of a real curve on a tie; at each rank
 * q = (decoys + 1)/(targets + 1), made monotone from the bottom up, scaled by targets/decoys. The
 * score uses the threshold's fold-change limits (up `fcUp`, down `fcDown`) and alpha. Returns q
 * per target (NaN when it has no score), and for the FDR of the α cutoff's calls (`get_fdr`): the
 * decoys that cutoff would call, and the targets/decoys ratio.
 */
export function curveCuratorFdr(
  targets: Array<DecoyCurve | undefined>,
  decoys: DecoyCurve[],
  fcUp: number,
  fcDown: number,
  alpha: number
): { q: number[]; decoyCalled: number; ratio: number } {
  const score = (c: DecoyCurve): number =>
    relevanceScore(c.log2FC, c.f, c.n, c.log2FC < 0 ? fcDown : fcUp, alpha)
  const items: Array<{ s: number; decoy: boolean; i: number }> = []
  targets.forEach((c, i) => {
    const s = c ? score(c) : NaN
    if (Number.isFinite(s)) items.push({ s, decoy: false, i })
  })
  const decoyScores = decoys.map(score)
  for (const s of decoyScores) if (Number.isFinite(s)) items.push({ s, decoy: true, i: -1 })
  const nT = items.filter((x) => !x.decoy).length
  const nD = items.length - nT
  const q = new Array<number>(targets.length).fill(NaN)
  if (nT === 0 || nD === 0) return { q, decoyCalled: 0, ratio: NaN }
  const ratio = nT / nD
  items.sort((a, b) => b.s - a.s || Number(b.decoy) - Number(a.decoy))
  const raw = new Array<number>(items.length)
  let d = 0
  let t = 0
  items.forEach((x, k) => {
    if (x.decoy) d++
    else t++
    raw[k] = ((d + 1) / (t + 1)) * ratio
  })
  let runMin = Infinity
  for (let k = items.length - 1; k >= 0; k--) {
    runMin = Math.min(runMin, raw[k])
    if (!items[k].decoy) q[items[k].i] = Math.min(1, runMin)
  }
  const cut = -Math.log10(alpha)
  const decoyCalled = decoys.filter(
    (c, k) => decoyScores[k] >= cut && Math.abs(c.log2FC) >= (c.log2FC < 0 ? fcDown : fcUp)
  ).length
  return { q, decoyCalled, ratio }
}

/** The comparison group a curve-fit row belongs to (its comparison and context) — the unit its
 *  decoys were simulated for. */
export const curveGroupKey = (r: {
  comparison: string
  cell?: string
  cmpd: string
  dose: number | null
  time: number | null
  extra?: Record<string, string>
}): string =>
  [r.comparison, r.cell ?? '', r.cmpd, r.dose, r.time, JSON.stringify(r.extra ?? {})].join('|')

/**
 * Re-derive a curve fit's target–decoy q-values (`curve.q`) and the estimated FDR of its calls for
 * `t` — they depend on its alpha and fold-change limits. Only for CurveCurator's threshold; under
 * any other the rows come back as they are. Calls are made from these rows (by FDR they need the
 * q), so classify after this. Called by α, the FDR pools every group's decoys and calls; called by
 * FDR, it's the highest q among the calls (within the target by construction).
 */
export function applyCurveFdr<
  R extends {
    comparison: string
    cmpd: string
    dose: number | null
    time: number | null
    cell?: string
    extra?: Record<string, string>
    log2FC: number | null
    pP: number | null
    pQ: number | null
    curve?: CcTest
    rs?: { cc?: CcTest }
  }
>(
  rows: R[],
  decoys: Record<string, DecoyCurve[]> | undefined,
  t: ThresholdConfig
): { rows: R[]; fdr?: number; alphas?: Record<string, number> } {
  if (t.type !== 'curvecurator' || !decoys) return { rows }
  const alpha = Math.pow(10, -t.statMin)
  const groups = new Map<string, number[]>()
  rows.forEach((r, i) => {
    const k = curveGroupKey(r)
    const g = groups.get(k)
    if (g) g.push(i)
    else groups.set(k, [i])
  })
  const out = [...rows]
  let decoyCalled = 0
  const alphas: Record<string, number> = {}
  const byFdr = t.ccCallBy === 'fdr'
  const qMax = Math.pow(10, -(t.ccQMin ?? CC_Q_MIN))
  for (const [k, idx] of groups) {
    const ds = decoys[k]
    if (!ds?.length) continue
    const targets = idx.map((i) => {
      const r = rows[i]
      const cc = ccTestOf(r)
      return cc && r.log2FC != null ? { f: cc.f, log2FC: r.log2FC, n: cc.n } : undefined
    })
    let a = alpha
    let res = curveCuratorFdr(targets, ds, t.fcHigh, -t.fcLow, a)
    if (byFdr) {
      // Called by FDR, the score's curvature follows the cutoff the FDR settles on — as CurveCurator
      // sets it from α — so the hyperbola's wall stays on the fold-change limit: the effective α is
      // the lowest call's score, which reshapes the score (s0), which re-ranks… until it settles.
      for (let iter = 0; iter < 20; iter++) {
        let cut = Infinity
        targets.forEach((c, j) => {
          if (!c || !(res.q[j] <= qMax)) return
          const lim = c.log2FC < 0 ? -t.fcLow : t.fcHigh
          if (Math.abs(c.log2FC) < lim) return
          cut = Math.min(cut, relevanceScore(c.log2FC, c.f, c.n, lim, a))
        })
        if (!Number.isFinite(cut)) break // nothing within the target: keep α's shape
        const next = Math.min(0.999, Math.pow(10, -cut))
        if (Math.abs(Math.log10(next) - Math.log10(a)) < 1e-4) break
        a = next
        res = curveCuratorFdr(targets, ds, t.fcHigh, -t.fcLow, a)
      }
      // The calls are then exactly the boundary's — relevance ≥ −log₁₀ a and |FC| ≥ the limit — so
      // the line and the colours always agree. Where the ranking hasn't quite settled, step a down
      // until the highest q among those calls is within the target.
      const worstQ = (): number => {
        let m = -Infinity
        targets.forEach((c, j) => {
          if (!c) return
          const lim = c.log2FC < 0 ? -t.fcLow : t.fcHigh
          if (curveCuratorSignificant(c.log2FC, c.f, c.n, lim, a)) m = Math.max(m, res.q[j])
        })
        return m
      }
      for (let guard = 0; guard < 60 && worstQ() > qMax; guard++) {
        a *= 0.9
        res = curveCuratorFdr(targets, ds, t.fcHigh, -t.fcLow, a)
      }
      alphas[k] = a
    }
    // Called by FDR, each curve carries its group's settled α: its call is CurveCurator's at that α.
    idx.forEach((i, j) => {
      const r = rows[i]
      const set = { q: res.q[j], ...(byFdr ? { ccAlpha: a } : { ccAlpha: undefined }) }
      if (r.curve) out[i] = { ...r, curve: { ...r.curve, ...set } }
      else if (r.rs?.cc) out[i] = { ...r, rs: { ...r.rs, cc: { ...r.rs.cc, ...set } } }
    })
    if (Number.isFinite(res.ratio)) decoyCalled += res.decoyCalled * res.ratio
  }
  const calls = out.filter((r) => classifyCompareRow(r, t).signf)
  // By FDR with nothing within the target there's no FDR to report (NaN), not a 0%.
  if (byFdr)
    return {
      rows: out,
      fdr: calls.length ? calls.reduce((m, r) => Math.max(m, ccTestOf(r)?.q ?? 0), 0) : NaN,
      alphas
    }
  return { rows: out, fdr: Math.min(1, (decoyCalled + 1) / (calls.length + 1)) }
}
