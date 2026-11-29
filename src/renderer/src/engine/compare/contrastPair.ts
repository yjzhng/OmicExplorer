/**
 * A PAIRED Contrast (runContrastPair): two independent value series — two datasets' side rows —
 * each narrowed to its picked slices (applyFix; nothing is pooled across a condition), collapsed to
 * one row per gene and matched context, joined, and called for divergence by the same band /
 * cutoff model as the condition-split run. Holds the side-row and pin types and the slice helpers
 * the dry run (contrastPairPreview.ts) shares.
 */
import { type ConditionKey, condLabel, condsIn, customSlug, isCustomCond } from '../types'
import {
  type ContrastFeatureId,
  type ContrastResult,
  type ContrastResultRow,
  type ContrastStat,
  valueCutoffs,
  type ValueCutoffs
} from './contrast'
import { ctxExtra, sub } from './contrastRun'
import { addGaussianOutliers } from './contrastCalls'

/** One per-gene value on one side of a PAIRED contrast: a scalar keyed by uniqID + condition
 *  context. From a Compare it is the log2FC (with its significance); from a Standardize it is a
 *  per-sample log10 abundance (runContrastPair averages replicates + unmatched dims to the matched
 *  context). */
export interface ContrastSideRow {
  uniqID: string
  cell?: string | null
  cmpd?: string | null
  dose?: number | null
  time?: number | null
  /** custom condition slug → value */
  extra?: Record<string, string>
  value: number | null
  signf?: boolean
  effect?: string
  pP?: number | null
  pQ?: number | null
  /** uncertainty of `value` (log2 scale): fold-change SE (Compare) — for Standardize it's left
   *  null here and computed as the abundance SD across replicates in aggregateSide. */
  se?: number | null
  /** the replicates behind `value`, on its scale (a sample row: just its own value) — pooled by
   *  aggregateSide into the result's FC1reps / FC2reps */
  reps?: number[]
}

/** A paired contrast: two independent value series (two datasets), joined side-by-side by
 *  uniqID + the matched context, then scored for divergence by the same band/outlier model as the
 *  single-input condition-split contrast. */
/** Per side, the values each condition is narrowed to. A list is the side's explicit pick — on a
 *  matched condition the values it pairs on, on an unmatched one its slice, which must come to one
 *  value: nothing is ever pooled across a condition (a side with a single value needs no pin).
 *  Replicates are the only thing averaged. A bare string is a saved pin from before lists, which
 *  only ever fixed an UNMATCHED condition. */
export type PairPins = Partial<Record<ConditionKey, string | string[]>>
export interface PairFix {
  a: PairPins
  b: PairPins
}

export interface ContrastPairInput {
  sideA: ContrastSideRow[]
  sideB: ContrastSideRow[]
  /** context dims to align the two sides on (joined with uniqID) */
  match: ConditionKey[]
  /** the slice each unmatched condition is fixed to, per side (see PairFix) */
  fix?: PairFix
  relationship?: 'correlated' | 'independent'
  /** the statistic's cutoffs (see ContrastStat) */
  stat?: ContrastStat
  /** independent: the feature contrasted and the cutoffs its inputs call by (see ContrastInput) */
  feature?: ContrastFeatureId
  cutoffDefaults?: Partial<ValueCutoffs>
  /** axis labels for the two sides (the two input tiles' names). */
  labelA?: string
  labelB?: string
  /** the conditions a side's name may state a fixed slice of: the input datasets' active ones —
   *  one a Subset narrowed to a single value isn't (the rows still carry it). Unset = any. */
  nameConds?: ConditionKey[]
  /** keep a divergent call only where a side is itself significant. Off when the sides carry no
   *  per-side significance (abundance / Standardize inputs). */
  driverMask?: boolean
}

/** Read a condition value off a side row (numbers for dose/time), '' / null when absent. */
export const csval = (r: ContrastSideRow, c: ConditionKey): string | number | null =>
  isCustomCond(c)
    ? (r.extra?.[customSlug(c)] ?? '')
    : ((r as unknown as Record<string, string | number | null>)[c] ?? null)

/** Collapse a side to one row per (uniqID + matched context): mean of its values (pooling
 *  replicates and any unmatched dims), OR-ed significance, best (largest −log10) p per group. */
function aggregateSide(rows: ContrastSideRow[], ctx: ConditionKey[]): Map<string, ContrastSideRow> {
  const groups = new Map<string, ContrastSideRow[]>()
  for (const r of rows) {
    const k = [r.uniqID, ...ctx.map((c) => String(csval(r, c)))].join('¦')
    let arr = groups.get(k)
    if (!arr) groups.set(k, (arr = []))
    arr.push(r)
  }
  const best = (grp: ContrastSideRow[], key: 'pP' | 'pQ'): number | null =>
    grp.reduce<number | null>((m, r) => {
      const v = r[key]
      return v != null && (m == null || v > m) ? v : m
    }, null)
  const out = new Map<string, ContrastSideRow>()
  for (const [k, grp] of groups) {
    const vals = grp.map((r) => r.value).filter((v): v is number => v != null && Number.isFinite(v))
    const rep = grp[0]
    const mean = vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : null
    // Standard error of the aggregated value: if the rows carry a per-row SE (Compare
    // fold-changes), the mean's SE is √(Σ seᵢ²)/n; otherwise (Standardize abundances) it's the
    // replicate SD / √n. null when there's nothing to estimate from.
    const ses = grp.map((r) => r.se).filter((v): v is number => v != null && Number.isFinite(v))
    let se: number | null = null
    if (ses.length) {
      se = Math.sqrt(ses.reduce((s, v) => s + v * v, 0)) / ses.length
    } else if (vals.length >= 2 && mean != null) {
      const varr = vals.reduce((s, v) => s + (v - mean) ** 2, 0) / (vals.length - 1)
      se = Math.sqrt(varr) / Math.sqrt(vals.length)
    }
    const reps = grp.flatMap((r) => r.reps ?? []).filter((v) => Number.isFinite(v))
    out.set(k, {
      uniqID: rep.uniqID,
      cell: rep.cell,
      cmpd: rep.cmpd,
      dose: rep.dose,
      time: rep.time,
      ...ctxExtra(rep, ctx),
      value: mean,
      se,
      signf: grp.some((r) => r.signf),
      pP: best(grp, 'pP'),
      pQ: best(grp, 'pQ'),
      ...(reps.length ? { reps } : null)
    })
  }
  return out
}

/**
 * Paired contrast: join two value series (two datasets) on uniqID + the shared matched context, and
 * score divergence with the same band/outlier model as the single-input path. FC1 = side A's value,
 * FC2 = side B's. Values are fold-changes (Compare inputs) or mean log10 abundances (Standardize
 * inputs) — the caller decides which.
 *
 * The join is a FULL OUTER join: every (gene × matched context) present on EITHER side becomes a
 * row, with the absent side's FC left null. So a point measured at only one side's dose/time (e.g.
 * one dataset has fewer doses) is still carried — the table and the DR/TR response plots show it,
 * while the divergence model, scatter, and dumbbell (which all require both FCs) naturally skip it,
 * staying matched-only.
 */
export function runContrastPair(input: ContrastPairInput): ContrastResult {
  const method = input.relationship === 'independent' ? 'cutoff' : 'ols'
  const baseA = input.labelA || 'A'
  const baseB = input.labelB || 'B'
  const present = (rows: ContrastSideRow[], c: ConditionKey): boolean =>
    rows.some((r) => csval(r, c) !== null && csval(r, c) !== '')
  // Align only on the requested dims that both sides actually carry.
  const ctxConds = input.match.filter((c) => present(input.sideA, c) && present(input.sideB, c))
  // Every other condition must be pinned to one slice per side — never averaged across.
  const sideA = applyFix(input.sideA, input.fix?.a ?? {}, ctxConds)
  const sideB = applyFix(input.sideB, input.fix?.b ?? {}, ctxConds)
  const unpinned = unpinnedConditions(sideA, sideB, ctxConds)
  if (unpinned.length > 0)
    throw new Error(
      `Pick one ${unpinned.map((u) => `${u.cond} on ${u.side === 'a' ? baseA : baseB}`).join(', ')} — a condition is matched or fixed to one slice, never pooled.`
    )
  // Names carry the fixed slices ("KO vs WT (dose 5)") so axis titles say what was contrasted.
  const fixedConds = condsIn([...input.sideA, ...input.sideB]).filter(
    (c) =>
      !ctxConds.includes(c) &&
      (present(sideA, c) || present(sideB, c)) &&
      (!input.nameConds || input.nameConds.includes(c))
  )
  const labelA = `${baseA}${sliceSuffix(sideA, fixedConds, baseA)}`
  const labelB = `${baseB}${sliceSuffix(sideB, fixedConds, baseB)}`
  const comparison = `${labelA} | ${labelB}`

  const A = aggregateSide(sideA, ctxConds)
  const B = aggregateSide(sideB, ctxConds)

  const records: ContrastResultRow[] = []
  for (const key of new Set([...A.keys(), ...B.keys()])) {
    const a = A.get(key)
    const b = B.get(key)
    const rep = (a ?? b)! // one side is always present for a key drawn from either map
    records.push({
      uniqID: rep.uniqID,
      cell: ctxConds.includes('cell') ? ((rep.cell ?? null) as string | null) : undefined,
      cmpd: ctxConds.includes('cmpd') ? ((rep.cmpd ?? undefined) as string | undefined) : undefined,
      dose: ctxConds.includes('dose') ? (rep.dose ?? null) : null,
      time: ctxConds.includes('time') ? (rep.time ?? null) : null,
      ...ctxExtra(rep, ctxConds),
      cmp_cond: 'dataset',
      cmp1: labelA,
      cmp2: labelB,
      comparison,
      FC1: a?.value ?? null,
      FC2: b?.value ?? null,
      FC1err: a?.se ?? null,
      FC2err: b?.se ?? null,
      FC1reps: a?.reps ?? null,
      FC2reps: b?.reps ?? null,
      FCdiff: sub(a?.value ?? null, b?.value ?? null),
      P1: a?.pP ?? null,
      P2: b?.pP ?? null,
      Pdiff: sub(a?.pP ?? null, b?.pP ?? null),
      Q1: a?.pQ ?? null,
      Q2: b?.pQ ?? null,
      Qdiff: sub(a?.pQ ?? null, b?.pQ ?? null),
      signf1: a?.signf ?? false,
      signf2: b?.signf ?? false,
      effect1: a?.effect ?? 'none',
      effect2: b?.effect ?? 'none',
      thrsh: '',
      signf: false,
      effect: 'none'
    })
  }

  const driverMask = input.driverMask ?? true
  addGaussianOutliers(
    records,
    ctxConds,
    method,
    driverMask,
    input.stat,
    valueCutoffs(input.stat, input.feature, input.cutoffDefaults)
  )
  return {
    rows: records,
    comparisons: records.length ? [comparison] : [],
    classify: {
      ctxConds,
      driverMask,
      ...(input.cutoffDefaults
        ? { cutoffDefaults: { [input.feature ?? 'value']: input.cutoffDefaults } }
        : null)
    }
  }
}

export const valueSet = (rows: ContrastSideRow[], c: ConditionKey): Set<string> => {
  const out = new Set<string>()
  for (const r of rows) {
    const v = csval(r, c)
    if (v !== null && v !== '') out.add(String(v))
  }
  return out
}
export const numAware = (a: string, b: string): number =>
  a.localeCompare(b, undefined, { numeric: true })

/** " (dose 5 · cell K2)": the one slice a side sits at for each of `conds` (skipping conditions
 *  the side doesn't carry, or that still vary there). Appended to the dataset's name so labels and
 *  axis titles say which slices were contrasted; the preview table renders a trailing
 *  parenthetical faint, like its "vs" separator. */
export function sliceSuffix(
  rows: ContrastSideRow[],
  conds: ConditionKey[],
  /** the name the suffix qualifies: a slice value it already spells out (a select-mode side
   *  named after its pinned cmpd) isn't repeated — "CmpdA" rather than "CmpdA (cmpd CmpdA)" */
  base = ''
): string {
  const parts: string[] = []
  for (const c of conds) {
    const v = [...valueSet(rows, c)]
    if (v.length === 1 && !base.includes(v[0])) parts.push(`${condLabel(c)} ${v[0]}`)
  }
  return parts.length ? ` (${parts.join(' · ')})` : ''
}

/** Keep only the rows at each condition's picked values. A saved single-value pin on a MATCHED
 *  condition is ignored: it dates from before picks were lists, when a pin only ever fixed an
 *  unmatched condition — a stale one (fixed, then switched back to matched) would filter the two
 *  sides to different values and leave nothing to pair. A list applies either way. */
export function applyFix(
  rows: ContrastSideRow[],
  fix: PairPins,
  matched: ConditionKey[] = []
): ContrastSideRow[] {
  const pins: [ConditionKey, Set<string>][] = []
  for (const [c, v] of Object.entries(fix) as [ConditionKey, string | string[] | undefined][]) {
    if (Array.isArray(v)) {
      if (v.length > 0) pins.push([c, new Set(v.map(String))])
    } else if (v != null && v !== '' && !matched.includes(c)) pins.push([c, new Set([v])])
  }
  if (pins.length === 0) return rows
  return rows.filter((r) => pins.every(([c, vs]) => vs.has(String(csval(r, c) ?? ''))))
}

/** Conditions that would still be pooled: more than one value on a side, and neither matched nor
 *  (after `applyFix`) reduced to one value there. */
export function unpinnedConditions(
  sideA: ContrastSideRow[],
  sideB: ContrastSideRow[],
  matched: ConditionKey[]
): { cond: ConditionKey; side: 'a' | 'b' }[] {
  const out: { cond: ConditionKey; side: 'a' | 'b' }[] = []
  for (const c of condsIn([...sideA, ...sideB])) {
    if (matched.includes(c)) continue
    if (valueSet(sideA, c).size > 1) out.push({ cond: c, side: 'a' })
    if (valueSet(sideB, c).size > 1) out.push({ cond: c, side: 'b' })
  }
  return out
}
