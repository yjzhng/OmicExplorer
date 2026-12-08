/**
 * CurveCurator's significance (thresholding.py): the F distribution's quantiles, the SAM-style
 * relevance score and its call, the decision boundary and fold-change wall it draws on a volcano,
 * and a curve-fit row's final model — the 4PL, or flat (M0) when its F-test doesn't reject.
 */
import {
  applyThreshold,
  type ThresholdCall,
  type ThresholdConfig,
  validFilterPasses,
  type ReplicateCoverage
} from '../stats/stats'
import { curveDofs, F_LOC, fSurvival } from './curveFit'

// ── CurveCurator's significance: the relevance score (thresholding.py) ───────────────────────

/** The F(dfn, dfd) quantile at probability p, shifted by `loc` — scipy's `f.ppf(p, dfn, dfd,
 *  loc)` — by bisection on the survival function. */
export function fQuantile(p: number, dfn: number, dfd: number, loc = 0): number {
  return fInverseSurvival(1 - p, dfn, dfd, loc)
}

/** The F value with upper-tail probability `tail` (scipy's `f.isf`) — exact for tiny tails,
 *  where 1 − p would round away. */
export function fInverseSurvival(tail: number, dfn: number, dfd: number, loc = 0): number {
  if (!(tail > 0 && tail < 1) || !(dfn > 0) || !(dfd > 0)) return NaN
  let lo = 0
  let hi = 1
  while (fSurvival(hi, dfn, dfd) > tail && hi < 1e12) hi *= 2
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2
    if (fSurvival(mid, dfn, dfd) > tail) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2 + loc
}

/** The F a CurveCurator curve of `n` points would need for raw p `p` — on that scale another test
 *  (a 4PL surface's adjusted F) runs through CurveCurator's relevance score and decoy FDR as is. */
export function ccEquivalentF(p: number, n: number): number {
  if (!(p < 1)) return 0
  const { dfn, dfd } = curveDofs(n)
  return fInverseSurvival(Math.max(p, 1e-300), dfn, dfd, F_LOC)
}

/** CurveCurator's SAM fudge factor for a fold-change limit and alpha: s0 = FC_lim / √F⁻¹(1 − α)
 *  (`get_s0`, one-sided, called without a loc). */
function samS0(fcLim: number, alpha: number, dfn: number, dfd: number): number {
  const key = `${fcLim}|${alpha}|${dfn}|${dfd}`
  let s0 = s0Cache.get(key)
  if (s0 === undefined) {
    const q = fQuantile(1 - alpha, dfn, dfd)
    s0 = q > 0 ? Math.abs(fcLim) / Math.sqrt(q) : 0
    if (s0Cache.size > 10_000) s0Cache.clear()
    s0Cache.set(key, s0)
  }
  return s0
}
/** s0 per (limit, α, degrees of freedom) — the same few values for every curve, each a 200-step
 *  search, so computed once. */
const s0Cache = new Map<string, number>()

/**
 * CurveCurator's relevance score for one curve: its F statistic shrunk by its fold change,
 * 1/√F_adj = 1/√F + s0/|FC| (`sam_correction`), then −log₁₀ of F_adj's p-value on the same
 * recalibrated distribution. `fcLim` and `alpha` are the two asymptotes (s0 follows from them);
 * `n` is the curve's point count (control included), which sets its degrees of freedom.
 */
export function relevanceScore(
  log2FC: number,
  f: number,
  n: number,
  fcLim: number,
  alpha: number
): number {
  if (!Number.isFinite(log2FC) || !Number.isFinite(f) || n <= 4) return NaN
  const { dfn, dfd } = curveDofs(n)
  const s0 = samS0(fcLim, alpha, dfn, dfd)
  const fAdj = 1 / (1 / Math.sqrt(f) + s0 / Math.abs(log2FC)) ** 2
  return -Math.log10(Math.max(fSurvival(fAdj, dfn, dfd, F_LOC), 1e-300))
}

/** CurveCurator's call (`define_regulated_curves`): relevance score ≥ −log₁₀ α AND |FC| ≥ FC_lim. */
export function curveCuratorSignificant(
  log2FC: number,
  f: number,
  n: number,
  fcLim: number,
  alpha: number
): boolean {
  return (
    Math.abs(log2FC) >= fcLim && relevanceScore(log2FC, f, n, fcLim, alpha) >= -Math.log10(alpha)
  )
}

/** The decision boundary on a volcano (−log₁₀ raw p against log₂FC) for curves of `n` points:
 *  the p a curve at |FC| needs to be called. Infinity inside the fold-change wall. The relevance
 *  cutoff is −log₁₀ α unless `cutoff` sets another (calling by FDR); α still shapes it (s0). */
export function curveCuratorBoundary(
  absFC: number,
  n: number,
  fcLim: number,
  alpha: number,
  cutoff = -Math.log10(alpha)
): number {
  if (absFC < fcLim || n <= 4) return Infinity
  const { dfn, dfd } = curveDofs(n)
  const s0 = samS0(fcLim, alpha, dfn, dfd)
  const qL = fInverseSurvival(10 ** -cutoff, dfn, dfd, F_LOC) // F_adj at the relevance cutoff
  const inv = 1 / Math.sqrt(qL) - s0 / absFC // 1/√F the curve itself needs
  if (!(inv > 0)) return Infinity
  return -Math.log10(Math.max(fSurvival(1 / inv ** 2, dfn, dfd, F_LOC), 1e-300))
}

/** The smallest |curve log₂FC| CurveCurator's relevance score can call at `alpha` for a curve of
 *  `n` points — the volcano boundary's vertical wall (curveCuratorBoundary is infinite inside
 *  it): the fold-change limit, or further out where the cutoff's own F needs more. */
export function curveCuratorWall(
  n: number,
  fcLim: number,
  alpha: number,
  cutoff = -Math.log10(alpha)
): number {
  if (n <= 4) return Infinity
  const { dfn, dfd } = curveDofs(n)
  const s0 = samS0(fcLim, alpha, dfn, dfd)
  const qL = fInverseSurvival(10 ** -cutoff, dfn, dfd, F_LOC)
  return Math.max(fcLim, s0 * Math.sqrt(qL))
}

/** A result row's significance call under `t`: CurveCurator's relevance score from the row's
 *  curve when that's the threshold type, otherwise the usual cutoff on its p or q. */
export function classifyCompareRow(
  r: {
    log2FC: number | null
    pP: number | null
    pQ: number | null
    incomplete?: boolean
    coverage?: ReplicateCoverage
    sam?: { incomplete?: boolean; rawPGate?: number | null }
    curve?: CcTest
    rs?: { cc?: CcTest }
  },
  t: ThresholdConfig
): ThresholdCall {
  const call = validFilterPasses(
    t,
    r.coverage,
    r.incomplete || (t.type === 'sam_fdr' && r.sam?.incomplete)
  )
    ? classifyCall(r, t)
    : { signf: false, effect: 'none' as const }
  return r.curve ? { ...call, model: curveModel(r, t) } : call
}

/** The per-row test CurveCurator's relevance score and target–decoy FDR run on: its F, its point
 *  count n (which sets the F's recalibrated distribution), its decoy q and — called by FDR — the
 *  α its group settled on. */
export interface CcTest {
  f: number
  n: number
  q?: number
  ccAlpha?: number
}

/** A row's CurveCurator test: a 4PL curve's, or a 4PL surface's (`rs.cc` — see scoreJoint4pl). */
export const ccTestOf = (r: { curve?: CcTest; rs?: { cc?: CcTest } }): CcTest | undefined =>
  r.curve ?? r.rs?.cc

/** A curve's final model: the 4PL when its F-test (the row's raw p, `pP` = −log₁₀ p) rejects the
 *  flat null at the threshold's α — 10^−statMin, or under CurveCurator called by FDR the α its
 *  comparison settled on — else M0. Independent of the fold-change limit and the call itself: a
 *  curve can be real (4PL) yet called none for a small fold change. */
export function curveModel(
  r: { pP: number | null; curve?: { ccAlpha?: number } },
  t: ThresholdConfig
): '4PL' | 'M0' {
  const alpha =
    (t.type === 'curvecurator' && t.ccCallBy === 'fdr' ? r.curve?.ccAlpha : undefined) ??
    10 ** -t.statMin
  return r.pP != null && Number.isFinite(r.pP) && r.pP >= -Math.log10(alpha) ? '4PL' : 'M0'
}

/** How a flat curve's potency reads: none — 'na', the default: with no step there is no midpoint,
 *  as a gene with no difference has no p — or 'zero' (a plot's "force pEC50"): pEC50 0 (EC50
 *  1 M), placed as the least potent. Either way not the fit's midpoint, which a flat curve can't
 *  place: its dosed points a little off the control send it below the lowest dose, to the bound —
 *  the most potent pEC50 the fit allows. */
export type FlatPotency = 'na' | 'zero'

/** Whether a curve-fit row is flat: its final model is M0 — its F-test doesn't reject the flat
 *  line at the threshold's α (`model`; on a result classified before it was kept, from its p and
 *  `t`). */
export function curveIsFlat(
  r: { model?: '4PL' | 'M0'; pP: number | null; curve?: { ccAlpha?: number } },
  t?: ThresholdConfig
): boolean {
  if (r.model) return r.model === 'M0'
  return !!r.curve && !!t && curveModel(r, t) === 'M0'
}

/** A flat curve's pEC50 as `mode` reads it (see FlatPotency): 0, or none. */
export const flatPEC50 = (mode: FlatPotency | undefined): number | undefined =>
  mode === 'zero' ? 0 : undefined

function classifyCall(
  r: Parameters<typeof classifyCompareRow>[0],
  t: ThresholdConfig
): ThresholdCall {
  const fc = r.log2FC ?? NaN
  // SAM: require its permutation q and the raw-p curve to pass, then apply the validity mask.
  // For complete proteins the two scores agree, so only incomplete rows need a separate gate.
  if (t.type === 'sam_fdr') {
    const signf =
      Number.isFinite(fc) &&
      Number.isFinite(r.pP) &&
      (r.pQ ?? -Infinity) >= t.statMin &&
      (!r.sam?.incomplete || (r.sam.rawPGate ?? -Infinity) >= t.statMin)
    return { signf, effect: signf ? (fc > 0 ? 'up' : fc < 0 ? 'down' : 'none') : 'none' }
  }
  if (t.type === 'curvecurator') {
    const lim = fc < 0 ? -t.fcLow : t.fcHigh
    // By α: the relevance score's own cutoff. By FDR: the same, at the α its comparison settled on
    // for the target (applyCurveFdr) — none until that's been worked out (no decoys, no FDR).
    const cc = ccTestOf(r)
    const a = t.ccCallBy === 'fdr' ? cc?.ccAlpha : Math.pow(10, -t.statMin)
    const signf = !!cc && a != null && curveCuratorSignificant(fc, cc.f, cc.n, lim, a)
    return { signf, effect: signf ? (fc > 0 ? 'up' : 'down') : 'none' }
  }
  const stat = t.statType === 'pP' ? r.pP : r.pQ
  return applyThreshold(fc, stat ?? NaN, t)
}
