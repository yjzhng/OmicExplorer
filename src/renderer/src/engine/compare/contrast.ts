/**
 * Contrast: join two primary comparison tables side-by-side (FC1/FC2/FCdiff) and
 * flag divergent genes. No new statistical test — per-side significance (signf1/signf2)
 * comes from the primary step.
 *
 * Reimplements omicViz scripts/stats/comparisons.py `_compare_from_norm`,
 * `_add_gaussian_outliers` (ols), and `_mask_by_driver_signf`
 * (see [[omicviz-conceptual-reuse]]). relationship: correlated → OLS prediction
 * band; independent → a value cutoff on each axis, as a volcano's (see ValueCutoffs) — in place
 * of omicViz's robust per-axis Gaussian.
 */
import { snapStatMin } from '../stats/stats'
import { fromLog10, type ValueScale } from '../data/scale'
import type { CompareResultRow, ConditionKey } from '../types'

export interface ContrastInput {
  /** pooled primary rows (from one or more veh_norm / direct runs), sliced by `condition` */
  rows: CompareResultRow[]
  /** the condition contrasted over — becomes the result's `cmp_cond` axis */
  condition: ConditionKey
  /** the two levels of `condition`: [numerator → FC1, denominator → FC2] */
  pair: [string, string]
  /** correlated → OLS band; independent → a value cutoff per axis */
  relationship?: 'correlated' | 'independent'
  /** the statistic's cutoffs (see ContrastStat) */
  stat?: ContrastStat
  /** independent: the feature contrasted (absent = the sides' own value) and the cutoffs its
   *  inputs call by — a Compare's fold change and significance limits — that `stat.values` may
   *  override (see valueCutoffs) */
  feature?: ContrastFeatureId
  cutoffDefaults?: Partial<ValueCutoffs>
  /** keep a divergent call only where a side is itself significant. Off for abundance inputs
   *  (Standardize-fed split) which carry no per-side significance. Defaults to true. */
  driverMask?: boolean
}

/** Linear cutoff: the four tails — each axis (A = y, B = x), above and below. */
export type AxisTail = 'aUp' | 'aDown' | 'bUp' | 'bDown'
export const AXIS_TAILS: AxisTail[] = ['aUp', 'aDown', 'bUp', 'bDown']

/** Linear cutoff (independent): a value on each tail, as a volcano's fold-change and significance
 *  lines — a gene beyond it on either axis is called. In the feature's units as the scatter plots
 *  it (log₂FC, −log₁₀ p or q, SD, CV, pEC50; an abundance in log₁₀, as stored); null = no cutoff on
 *  that tail. */
export type ValueCutoffs = Record<AxisTail, number | null>

/** A feature cut on its upper tails only: significance (−log₁₀ p) — a gene less significant than
 *  the rest isn't a finding, and the values stop at 0. */
export const upperOnly = (feature: ContrastFeatureId | undefined): boolean => feature === 'p'

export interface ContrastStat {
  /** correlated only — what the band is centred on: 'linear' (default) a line fitted through the
   *  two sides (OLS; genes outside its prediction band diverge), 'identity' the line y = x itself
   *  ("the same response on both sides"; nothing fitted, the spread the residuals' RMS about it) */
  model?: 'linear' | 'identity'
  /** prediction band confidence, 0–1 (default 0.99); the UP tail (above the line) while
   *  `asymmetric` */
  bandConfidence?: number
  /** correlated: a separate level for the band below the line (`bandConfidenceDown`). Off
   *  (default): mirrored. */
  asymmetric?: boolean
  bandConfidenceDown?: number
  /** linear cutoff: the values set per feature and tail, over the ones the inputs call by
   *  (valueCutoffs) — null there = no cutoff on that tail */
  values?: Partial<Record<ContrastFeatureId, Partial<ValueCutoffs>>>
}
export const CONTRAST_STAT_DEFAULTS = { bandConfidence: 0.99 } as const

/** The band's levels as the engine applies them (the bottom mirrors the top unless asymmetric). */
export function statTails(stat: ContrastStat = {}): { confUp: number; confDown: number } {
  const confUp = stat.bandConfidence ?? CONTRAST_STAT_DEFAULTS.bandConfidence
  const confDown = stat.asymmetric ? (stat.bandConfidenceDown ?? confUp) : confUp
  return { confUp, confDown }
}

/** A feature's linear cutoffs: each tail as set (`stat.values`, null = none), else the one its
 *  inputs call by (`defaults`), else none. Significance is cut on its upper tails only. */
export function valueCutoffs(
  stat: ContrastStat | undefined,
  feature: ContrastFeatureId | undefined,
  defaults: Partial<ValueCutoffs> | undefined
): ValueCutoffs {
  const own = stat?.values?.[feature ?? 'value'] ?? {}
  const out = {} as ValueCutoffs
  for (const t of AXIS_TAILS) {
    const v = own[t] !== undefined ? own[t] : defaults?.[t]
    out[t] = upperOnly(feature) && (t === 'aDown' || t === 'bDown') ? null : (v ?? null)
  }
  return out
}

/** The linear cutoffs as a result's `thrsh` names them — and as the scatter reads them back to
 *  draw its lines (cutoffsFromLabel): "cutoff A ≥ 1, ≤ -1 · B ≥ 1.3". */
export function cutoffLabel(c: ValueCutoffs): string {
  const side = (tag: string, up: number | null, down: number | null): string => {
    const parts = [up != null ? `≥ ${up}` : null, down != null ? `≤ ${down}` : null].filter(Boolean)
    return `${tag} ${parts.length ? parts.join(', ') : 'none'}`
  }
  return `cutoff ${side('A', c.aUp, c.aDown)} · ${side('B', c.bUp, c.bDown)}`
}

/** The linear cutoffs a `thrsh` label (cutoffLabel) names; null for another statistic's. */
export function cutoffsFromLabel(thrsh: string): ValueCutoffs | null {
  if (!thrsh.startsWith('cutoff ')) return null
  const num = (part: string | undefined, sign: '≥' | '≤'): number | null => {
    const m = part ? new RegExp(`${sign} (\\S+?)(?:,|$)`).exec(part) : null
    return m && Number.isFinite(Number(m[1])) ? Number(m[1]) : null
  }
  const [a, b] = thrsh
    .slice('cutoff '.length)
    .split(' · ')
    .map((p) => p.slice(2))
  return { aUp: num(a, '≥'), aDown: num(a, '≤'), bUp: num(b, '≥'), bDown: num(b, '≤') }
}

/** What a Contrast compares on its two sides — picked on the results page's switcher row, which
 *  every plot of the Contrast follows. 'value' is the side's own value (a Compare's log₂FC — a
 *  curve fit's curve or peak fold change — or Clean data's abundance); the rest are further
 *  per-gene features of the same inputs: Clean data's replicate SD (log₁₀) and CV (%), a Compare's
 *  significance (−log₁₀ p or q, as it calls by), a curve fit's pEC50. */
export type ContrastFeatureId = 'value' | 'sd' | 'cv' | 'p' | 'pec50'

export interface ContrastResultRow {
  /** the feature this row contrasts and its name on the switcher and the value axes — absent
   *  when the inputs offer one feature only (then nothing is switched) */
  featureId?: ContrastFeatureId
  feature?: string
  uniqID: string
  cell?: string | null
  cmpd?: string | null
  dose: number | null
  time: number | null
  /** custom condition slug → value, carried as context like the preset columns */
  extra?: Record<string, string>
  cmp_cond: string
  cmp1: string
  cmp2: string
  comparison: string
  FC1: number | null
  FC2: number | null
  /** standard error of each side's value (log2 scale): fold-change SE (Compare/two-way) or the mean
   *  abundance SE, SD/√n (Standardize). Drives the DR/TR error bands; null when < 2 reps. */
  FC1err?: number | null
  FC2err?: number | null
  /** each side's replicates on its value's scale — a Compare's per-replicate log2 ratio to the
   *  control mean, or a Standardize's per-sample log10 abundance. Drawn as the DR/TR points;
   *  absent when the side carried none (older results, a curve fit). Not a table column. */
  FC1reps?: number[] | null
  FC2reps?: number[] | null
  FCdiff: number | null
  P1: number | null
  P2: number | null
  Pdiff: number | null
  Q1: number | null
  Q2: number | null
  Qdiff: number | null
  signf1: boolean
  signf2: boolean
  effect1: string
  effect2: string
  thrsh: string
  signf: boolean
  effect: string
}

export interface ContrastResult {
  rows: ContrastResultRow[]
  comparisons: string[]
  /** how the divergence calls were grouped (by comparison + these context conditions) and masked
   *  (by a side's own significance), and each feature's linear cutoffs from its inputs — what
   *  reclassifyContrast needs to redo them under new cutoffs without a re-run. Absent on results
   *  from before it was kept. */
  classify?: {
    ctxConds: ConditionKey[]
    driverMask: boolean
    cutoffDefaults?: Partial<Record<ContrastFeatureId, Partial<ValueCutoffs>>>
  }
  /** What the FC1/FC2 side values represent: 'fc' = log2 fold-change (Compare-fed contrasts),
   *  'quantity' = log10 quantity — abundance, or a fraction of a reference protein (valueUnit) —
   *  from a Clean-data-fed pair. Drives axis labelling; defaults to 'fc'. */
  valueKind?: 'quantity' | 'fc'
  /** an abundance contrast's sides as fractions of a reference protein (valueUnitOf) */
  valueUnit?: 'fraction'
}

const onScale = new WeakMap<ContrastResultRow[], Map<ValueScale, ContrastResultRow[]>>()
/** An abundance contrast's rows (sides stored as log₁₀ abundance) with their side values, their
 *  errors and their difference put on `scale` — the scale the plots show Clean data on (see
 *  presentScaleOf). A log base is a plain rescale; linear takes the values back out of the log
 *  (geometric means), the errors by the delta method and the difference as linear A − B. The
 *  statistics are untouched. Cached per row array and scale. */
export function quantityOnScale(rows: ContrastResultRow[], scale: ValueScale): ContrastResultRow[] {
  if (scale === 'log10') return rows
  let byScale = onScale.get(rows)
  if (!byScale) onScale.set(rows, (byScale = new Map()))
  const hit = byScale.get(scale)
  if (hit) return hit
  const out = rows.map((r) => rowOnScale(r, scale))
  byScale.set(scale, out)
  return out
}

/** The fields of a contrast row quantityOnScale moves. */
type SideValues = Pick<
  ContrastResultRow,
  'featureId' | 'FC1' | 'FC2' | 'FC1err' | 'FC2err' | 'FC1reps' | 'FC2reps'
> & { FCdiff?: number | null }

/** One abundance contrast row on `scale` (see quantityOnScale) — the row itself where it isn't
 *  the abundance (a spread keeps its own units) or the scale is log10 (how it's stored). */
export function rowOnScale<R extends SideValues>(r: R, scale: ValueScale): R {
  // only the abundance itself is rescaled — a spread (SD, CV) keeps its own units
  if (scale === 'log10' || (r.featureId && r.featureId !== 'value')) return r
  if (scale === 'log2') {
    const k = 1 / Math.log10(2)
    const m = (v: number | null | undefined): number | null =>
      v == null || !Number.isFinite(v) ? (v ?? null) : v * k
    return {
      ...r,
      FC1: m(r.FC1),
      FC2: m(r.FC2),
      FC1err: m(r.FC1err),
      FC2err: m(r.FC2err),
      FC1reps: r.FC1reps?.map((v) => v * k),
      FC2reps: r.FC2reps?.map((v) => v * k),
      FCdiff: m(r.FCdiff)
    }
  }
  const f = (v: number | null | undefined): number | null =>
    v == null || !Number.isFinite(v) ? null : fromLog10(v, scale)
  const a = f(r.FC1)
  const b = f(r.FC2)
  // d(10^v) = ln10 · 10^v · dv
  const err = (lin: number | null, e: number | null | undefined): number | null =>
    lin == null || e == null || !Number.isFinite(e) ? null : Math.LN10 * lin * e
  return {
    ...r,
    FC1: a,
    FC2: b,
    FC1err: err(a, r.FC1err),
    FC2err: err(b, r.FC2err),
    FC1reps: r.FC1reps?.map((v) => fromLog10(v, scale)),
    FC2reps: r.FC2reps?.map((v) => fromLog10(v, scale)),
    FCdiff: a != null && b != null ? a - b : null
  }
}

/** The y range a contrast's per-gene response plot shares over every gene (ResponseCompareView's
 *  global scale): both sides' values, ± their errors with `errors`, their replicates with
 *  `points`, padded 5% — null when nothing is finite. */
export function contrastYRange(
  rows: Iterable<Pick<SideValues, 'FC1' | 'FC2' | 'FC1err' | 'FC2err' | 'FC1reps' | 'FC2reps'>>,
  errors: boolean,
  points: boolean
): [number, number] | null {
  let lo = Infinity
  let hi = -Infinity
  for (const r of rows) {
    for (const [v, e] of [
      [r.FC1, r.FC1err],
      [r.FC2, r.FC2err]
    ] as const) {
      if (v == null || !Number.isFinite(v)) continue
      const err = errors && e != null && Number.isFinite(e) ? Math.abs(e) : 0
      if (v - err < lo) lo = v - err
      if (v + err > hi) hi = v + err
    }
    if (points)
      for (const v of [...(r.FC1reps ?? []), ...(r.FC2reps ?? [])]) {
        if (!Number.isFinite(v)) continue
        if (v < lo) lo = v
        if (v > hi) hi = v
      }
  }
  if (!(lo <= hi)) return null
  const pad = (hi - lo || 1) * 0.05
  return [lo - pad, hi + pad]
}

/** A curve fit's own value as a contrast feature: its curve fold change (the switcher's name, and
 *  the value axes' title). */
export const CURVE_FC_FEATURE = 'curve log₂FC'

/** A contrast facet's value-axis title when it shows a feature other than the sides' own value
 *  (that one keeps its usual title — log₂FC, or abundance on the plots' scale — unless it's a
 *  curve fit's: curve log₂FC); null otherwise. */
export function contrastFeatureLabel(rows: ContrastResultRow[]): string | null {
  const r = rows.find((x) => x.featureId)
  if (!r) return null
  if (r.featureId !== 'value') return r.feature ?? null
  return r.feature === CURVE_FC_FEATURE ? r.feature : null
}

const byFeature = new WeakMap<ContrastResultRow[], Map<string, ContrastResultRow[]>>()
/** A contrast's rows of the feature `like` shows (all of them when it offers one) — what a plot
 *  scales over, so a global range never mixes features. Cached per row array, so it's stable. */
export function rowsOfFeature(
  rows: ContrastResultRow[],
  like: ContrastResultRow | undefined
): ContrastResultRow[] {
  const f = like?.featureId
  if (!f) return rows
  let m = byFeature.get(rows)
  if (!m) byFeature.set(rows, (m = new Map()))
  let hit = m.get(f)
  if (!hit) m.set(f, (hit = rows.filter((r) => r.featureId === f)))
  return hit
}

/** A contrast's rows of the feature named `label` — the switcher's pick, else its first (the
 *  sides' own value) — for a view that isn't faceted (the tables); all of them when it offers one.
 *  Cached as rowsOfFeature. */
export function rowsOfFeatureNamed(
  rows: ContrastResultRow[],
  label: string | undefined
): ContrastResultRow[] {
  const like = (label != null && rows.find((r) => r.feature === label)) || rows[0]
  return rowsOfFeature(rows, like)
}

/** A dragged scatter guide as a stat patch, written the way the Statistic panel writes it. A band
 *  edge: its confidence — the top edge (or, not asymmetric, either) the primary level, the bottom
 *  its own while asymmetric. An axis line: that tail's value for the feature on show (`feature`),
 *  rounded as the panel shows it — significance to a round p, as a volcano's line snaps. */
export function contrastStatDrag(
  stat: ContrastStat | undefined,
  edge: 'bandUp' | 'bandDown' | AxisTail,
  value: number,
  feature?: ContrastFeatureId
): Partial<ContrastStat> {
  if (edge === 'bandUp' || edge === 'bandDown') {
    // to 0.001% (the Statistic panel's finest tail)
    const c = Math.round(Math.min(0.99999, Math.max(0.5, value)) * 1e5) / 1e5
    return edge === 'bandDown' && stat?.asymmetric
      ? { bandConfidenceDown: c }
      : { bandConfidence: c }
  }
  const f = feature ?? 'value'
  const v = upperOnly(f) ? snapStatMin(value) : Math.round(value * 100) / 100
  return { values: { ...stat?.values, [f]: { ...stat?.values?.[f], [edge]: v } } }
}
