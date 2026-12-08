/**
 * The n-way ANOVA: per gene, a linear model on abundance — log₂, or the values as they are when
 * Clean data presents them unlogged (as the t-test follows it) — with every compared condition a
 * categorical factor at all its levels, terms up to an interaction-order cap (2 by default: the main
 * effects and every two-way interaction). See local/docs/general_factor_testing.md, stage 1.
 *
 * Per gene and context slice (the other conditions, matched like-for-like as the 2-way contrast
 * always matched them), it gives:
 *  - each term's type II sum of squares — the term against the model of every term that doesn't
 *    contain it — and its F-test against the residual variance;
 *  - the residual variance, plain or moderated (limma-style: towards an abundance-trend prior fitted
 *    across every gene of the run, splineFit's fitPrior);
 *  - the additive attribution: the grand mean and each term's contribution in every design cell
 *    (deviation coding, so in a balanced design a main effect is its level's marginal mean minus the
 *    grand mean), the seam the per-gene shares and a dataset decomposition read;
 *  - linear contrasts of the fitted cell means (a 2×2 interaction, a level against a control), each
 *    tested on the model's residual variance.
 *
 * A contrast's fold change is a log₂ ratio either way: on log₂ values its estimate itself; on linear
 * values the log₂ ratio of its fitted cell means (log₂(m₁₁·m₀₀ / m₁₀·m₀₁) for a 2×2), its SE by the
 * delta method — the t-test's convention. Its test is on the model's own scale.
 *
 * Every term and contrast is computed from the model's fitted cell means, so it holds unbalanced and
 * with missing cells (a column the observed cells can't separate is dropped from the fit); a
 * contrast is only reported for a gene measured in every cell it reads.
 */
import type { Moderation } from '../curves/splineCurve'
import { type ConditionKey, condLabel, type CondSelector, type StandardRow } from '../types'

/** A factor: a condition and the levels it takes in the model (the order fixes the coding). With
 *  `x`, a numeric condition as a **slope**: one column, linear in each level's position on its
 *  axis (log₁₀ or its own units; a 0 on a log axis one step below the lowest level), centred on
 *  the levels' mean — or at the shared baseline (AnovaInput.sharedBaseline). */
export interface AnovaFactor {
  condition: ConditionKey
  levels: string[]
  /** per level: its position on the slope's axis (absent: categorical) */
  x?: number[]
}

/** The vehicle design, for a categorical factor and a slope: the factor's control exists only at
 *  the slope's lowest level (DMSO only at dose 0). Every level is the control there, so one
 *  baseline (the control at that level) and a slope per treated level through it: the slope is
 *  anchored at its lowest level, the factor coded over its treated levels only, and no term with
 *  the factor but not the slope (its levels can't be shifted apart). */
export interface SharedBaseline {
  /** the categorical factor and the slope, by factor index */
  factor: number
  slope: number
  /** the factor's control level */
  control: string
}

/** A model term: one factor (a main effect) or several (their interaction), by factor index. */
export interface AnovaTerm {
  factors: number[]
  /** "cmpd", "cmpd × dose" */
  label: string
}

/** How the residual variance enters the tests: moderated towards the run's abundance-trend prior
 *  (limma-style; better at 2–3 replicates per cell), or each gene's own. */
export type AnovaVariance = 'moderated' | 'plain'

/** A linear contrast of cell means. A main contrast compares two levels of one factor, averaged over
 *  the others' levels; an interaction contrast is the difference of differences of two factors' two
 *  levels each (num₁ − den₁ at num₂, minus the same at den₂) — or, with `rest`, of three or more
 *  factors' (the n-way interaction: that 2×2 at num₃, minus it at den₃, …) — averaged over any
 *  further factors. */
export type AnovaContrast =
  | { kind: 'main'; a: ContrastSide }
  | { kind: 'interaction'; a: ContrastSide; b: ContrastSide; rest?: ContrastSide[] }
export type ContrastSide =
  | {
      /** factor index */
      factor: number
      num: string
      den: string
    }
  | {
      /** a slope factor's index: its change per unit of x (in place of a num − den) */
      factor: number
      slope: true
    }

export const isSlopeSide = (sd: ContrastSide): sd is { factor: number; slope: true } =>
  'slope' in sd

export interface AnovaInput {
  rows: StandardRow[]
  factors: AnovaFactor[]
  activeConditions: ConditionKey[]
  /** the highest interaction order modelled (default 2) */
  maxOrder?: number
  /** the vehicle design (see SharedBaseline) */
  sharedBaseline?: SharedBaseline
  variance?: AnovaVariance
  /** model log₂ abundance (default) or the values as they are (Clean data presenting them
   *  unlogged) */
  logScale?: boolean
  contrasts?: AnovaContrast[]
  /** the side selectors: a non-factor condition pinned (to the same values) on both is an inclusion
   *  filter on the context — only those values take part */
  num?: CondSelector
  den?: CondSelector
}

/** One gene's fit in one slice. */
export interface AnovaGene {
  uniqID: string
  coverage?: import('../stats/stats').ReplicateCoverage
  /** observations, and the residual df (observations − the fit's rank) */
  n: number
  dfResid: number
  /** residual variance: the gene's own, and the one its tests use (moderated, or its own) */
  s2: number
  s2Post: number
  /** the tests' denominator df (residual + prior df; 1e6 standing in for an infinite prior) */
  dfTest: number
  /** mean abundance on the model's scale (the prior's trend variable) */
  abundance: number
  /** per term (AnovaRun.terms order): type II SS, its df, F, p and q (BH per term across the run's
   *  genes in this slice) */
  ss: number[]
  df: number[]
  F: number[]
  p: number[]
  q: number[]
  /** the attribution: the grand mean, and per term its contribution in each design cell (by
   *  AnovaSlice.cells index; NaN for a cell this gene wasn't measured in) */
  grand: number
  contrib: number[][]
  /** per term: its contribution's root mean square over the gene's observations, on the model's
   *  scale — the term's effect size (on log₂ values, a fold change's scale) */
  rms: number[]
  /** per term: the effect size on log₂ — `rms` on log₂ values; on linear ones the same
   *  decomposition of the log₂ fitted cell means (NaN where a fitted mean isn't positive) — so a
   *  term's size reads as a fold change whatever the model's scale */
  rmsLog2: number[]
  /** per design cell (AnovaSlice.cells index): the gene's observations there (0 = not measured) —
   *  with s2Post, a cell mean's standard error */
  cellN: number[]
  /** per term: its share of the gene's total sum of squares (the residual's is 1 − their sum when
   *  the design is balanced) */
  share: number[]
}

/** A contrast's result for one gene in one slice. */
export interface AnovaContrastGene {
  uniqID: string
  coverage?: import('../stats/stats').ReplicateCoverage
  /** on the model's scale, and its SE (what the test reads) */
  estimate: number
  se: number
  /** the fold change as a log₂ ratio, and its SE (on log₂ values the estimate and its SE) */
  log2FC: number
  fcSE: number
  t: number
  df: number
  p: number
}

export interface AnovaSlice {
  /** the context: each non-factor condition's value in this slice */
  context: Array<[ConditionKey, string | number | null]>
  /** the design cells present (level index per factor) */
  cells: number[][]
  genes: AnovaGene[]
  /** per input contrast: its genes (those measured in every cell it reads), and the context
   *  values a row of it carries (from its first cell's samples) */
  contrasts: Array<{
    genes: AnovaContrastGene[]
    context: Array<[ConditionKey, string | number | null]>
  }>
}

export interface AnovaRun {
  replicateGroupSize?: number
  /** the model's scale */
  scale: 'log2' | 'linear'
  factors: AnovaFactor[]
  sharedBaseline?: SharedBaseline
  terms: AnovaTerm[]
  slices: AnovaSlice[]
  /** the context conditions a slice is matched on, and those some cell is invariant on (its single
   *  slice serving every value of them: a vehicle that only exists at dose 0) */
  context: ConditionKey[]
  fixed: ConditionKey[]
  /** the variance prior (moderated runs) */
  prior?: Moderation
}

/** The model's terms: every set of 1 … maxOrder factors, main effects first — under a shared
 *  baseline, none with its factor but not its slope. */
export function anovaTerms(
  factors: AnovaFactor[],
  maxOrder = 2,
  shared?: SharedBaseline
): AnovaTerm[] {
  const out: AnovaTerm[] = []
  const n = factors.length
  const pick = (start: number, size: number, acc: number[]): void => {
    if (acc.length === size) {
      out.push({ factors: acc, label: acc.map((i) => condLabel(factors[i].condition)).join(' × ') })
      return
    }
    for (let i = start; i < n; i++) pick(i + 1, size, [...acc, i])
  }
  for (let size = 1; size <= Math.min(maxOrder, n); size++) pick(0, size, [])
  return shared
    ? out.filter((t) => !t.factors.includes(shared.factor) || t.factors.includes(shared.slope))
    : out
}

/** A factor's columns in the model: a slope's one; a categorical factor's levels − 1 (under a
 *  shared baseline, its treated levels − 1). */
export function factorWidth(factors: AnovaFactor[], f: number, shared?: SharedBaseline): number {
  if (factors[f].x) return 1
  return factors[f].levels.length - (shared?.factor === f ? 2 : 1)
}
