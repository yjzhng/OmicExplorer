/**
 * An explicit comparison's run (runCompare): the numerator's rows split into context × axis-value
 * slices, each paired with its denominator slice (compareSlices), and tested — Welch t, SAM or the
 * batch-blocked t — into the comparison table. One path that subsumes direct and veh_norm.
 */
import {
  condPresent,
  condValue,
  comparisonSample,
  finaliseCompare,
  groupRowsBy,
  log2Pos,
  minimumCoverage,
  replicateCoverage,
  type RawStatRow,
  setCond,
  valEq
} from './compare'
import { classifyCompareRow } from '../curves/curveRelevance'
import { type SamGene, samTest } from './sam'
import { BATCH_COND, blockedTTest } from '../data/batch'
import { sampleLabel } from '../data/sampleLabel'
import {
  DEFAULT_THRESHOLD,
  SAM_PERMUTATIONS,
  SAM_S0,
  samPermutationConditions,
  type ThresholdConfig,
  welchTTest
} from '../stats/stats'
import {
  type CompareInput,
  type CompareResultRow,
  type ConditionKey,
  condLabel,
  type CondSelector,
  type StandardRow
} from '../types'
import {
  classifyConditions,
  denLevels,
  matchedConds,
  pinned,
  selectorMatch
} from './compareSelectors'
import type { CompareTableResult } from './direct'

/** A numerator group's value on a compared condition, for its label — or, when that condition is
 *  the curve's own axis (dose > 0 vs 0), the curve itself: its levels are all in the group. */
export const axisValueLabel = (
  c: ConditionKey,
  rep: StandardRow,
  curveAxis: ConditionKey | undefined
): string => (c === curveAxis ? `${condLabel(c)} curve` : String(condValue(rep, c) ?? ''))

/** How an explicit comparison lays out — shared by previewCompare and compareSlices so the dialog's
 *  preview and the run can't drift apart. */
export function compareLayout(input: CompareInput, numRows: StandardRow[]) {
  const { num, activeConditions: active, curveAxis } = input
  const roles = classifyConditions(input.rows, num, input.den, active, input.compared)
  const axisDims = roles.axis
  const axisSet = new Set(axisDims)
  const invariantSet = new Set(roles.invariant)
  const pool = new Set(input.pool ?? [])
  // Facet the numerator by every present condition except the axis, a curve's x-axis, and a pooled
  // condition (merged into one group on both sides). A multi-value numerator pin ON the axis also
  // fans out (each level is its own comparison), so include those in grouping.
  const facetDims = active.filter(
    (c) => !axisSet.has(c) && c !== curveAxis && !pool.has(c) && condPresent(numRows, c)
  )
  // …except a curve's own axis compared against its 0 (dose > 0 vs 0): its levels are the curve's
  // points, pooled into one curve per group.
  const numMultiAxis = axisDims.filter((c) => c !== curveAxis && (num[c]?.length ?? 0) > 1)
  const groupDims = [...facetDims, ...numMultiAxis]
  // Values carried onto each result row (not a curve's axis: the row is the whole curve).
  const contextDims = [...facetDims, ...axisDims.filter((c) => c !== curveAxis)]
  const matchSet = matchedConds(input, axisSet, invariantSet)
  return {
    axisDims,
    axisSet,
    invariantSet,
    facetDims,
    numMultiAxis,
    groupDims,
    contextDims,
    matchSet
  }
}

/** One numerator group and the denominator slice it is compared against. */
export interface CompareSlice {
  /** the numerator group's rows */
  grp: StandardRow[]
  denSlice: StandardRow[]
  /** "num | den" */
  label: string
  /** the group's representative row (its context values) */
  rep: StandardRow
}

/**
 * The numerator groups of an explicit comparison and each one's denominator slice. The comparison
 * *axis* is the ONE condition pinned on both sides with differing values (e.g. cmpd: drug vs dmso)
 * — that becomes `cmp_cond`, excluded from downstream faceting. Every other present condition
 * faceting the numerator is carried as context and matched like-for-like on the denominator —
 * except conditions the denominator is invariant on (see classifyConditions), whose single slice
 * serves every level. A curve fit's `curveAxis` is neither: each group pools all its levels.
 */
export function compareSlices(input: CompareInput): {
  slices: CompareSlice[]
  comparisons: string[]
  cmpCond: string
  /** the conditions whose values each result row carries */
  contextDims: ConditionKey[]
} {
  const { num, den, activeConditions: active, curveAxis } = input
  const numRows = input.rows.filter((r) => selectorMatch(num, r, active))
  const denRows = input.rows.filter((r) => selectorMatch(den, r, active))
  const { axisDims, groupDims, contextDims, matchSet } = compareLayout(input, numRows)

  // Label by the differing axis values; with no axis (degenerate overlap) fall back to each side's
  // full pin list so the comparison string is never blank.
  const hasAxis = axisDims.length > 0
  const pinLabel = (sel: CondSelector): string =>
    active
      .filter((c) => pinned(sel, c))
      .map((c) => (sel[c] as string[]).join('/'))
      .join(' · ')
  const groups = groupRowsBy(numRows, groupDims)
  const slices: CompareSlice[] = []
  const comparisons: string[] = []
  const cmpCond = axisDims.length
    ? axisDims.join(':')
    : (active.find((c) => pinned(num, c)) ?? 'cmpd')
  const levels = hasAxis ? denLevels(den, axisDims) : [[]]

  for (const grp of groups.values())
    for (const level of levels) {
      const rep = grp[0]
      // Denominator slice: the den rows at THIS reference level, further matched on the matched
      // context dims to this numerator group (a dim the denominator is invariant on is left free).
      const denSlice = denRows.filter(
        (d) =>
          level.every(([c, v]) => valEq(condValue(d, c), v)) &&
          groupDims.every((c) => {
            if (!matchSet.has(c)) return true
            const want = condValue(rep, c)
            return want == null ? condValue(d, c) == null : valEq(condValue(d, c), want)
          })
      )
      if (grp.length === 0 || denSlice.length === 0) continue

      const numAxisLabel = hasAxis
        ? axisDims.map((c) => axisValueLabel(c, rep, curveAxis)).join(' · ')
        : pinLabel(num)
      const denAxisLabel = hasAxis ? level.map(([, v]) => v).join(' · ') : pinLabel(den)
      const label = `${numAxisLabel || '(num)'} | ${denAxisLabel || '(den)'}`
      if (!comparisons.includes(label)) comparisons.push(label)
      slices.push({ grp, denSlice, label, rep })
    }
  return { slices, comparisons, cmpCond, contextDims }
}

/** Run an explicit numerator-vs-denominator comparison: a Welch t-test per numerator group
 *  against its denominator slice (see compareSlices). */
export function runCompare(input: CompareInput): CompareTableResult {
  const threshold: ThresholdConfig = input.threshold ?? { ...DEFAULT_THRESHOLD, statType: 'pQ' }
  // SAM's moderated difference only means anything on log values, so it always tests in log₂.
  const sam = threshold.type === 'sam_fdr'
  const transform = sam || (input.transform ?? true)
  const method = input.method ?? 'ttest'
  const transformed = transform && method === 'ttest'
  const statValue = (r: StandardRow): number => (transformed ? log2Pos(r.value) : (r.value ?? NaN))
  // A sample within one comparison: its every condition value and replicate.
  const sampleOf = (r: StandardRow): string => comparisonSample(r, input.activeConditions)
  const groupConditions = sam ? samPermutationConditions(threshold) : []
  const samValue = (r: StandardRow) => {
    const values = groupConditions.map((condition) => {
      const value = condValue(r, condition)
      return condition === BATCH_COND && !value ? input.samBatches?.[sampleLabel(r)] : value
    })
    return {
      uniqID: r.uniqID,
      sample: sampleOf(r),
      value: statValue(r),
      ...(values.length > 0 && values.every((value) => value != null && value !== '')
        ? { group: JSON.stringify(values) }
        : null)
    }
  }

  // Each value's batch, where the data carries batches ('' = in none) — named once per row, as a
  // denominator slice is read again for every numerator group.
  const batches = input.batches
  const named = new Map<StandardRow, string>()
  const batchOf = (r: StandardRow): string => {
    let b = named.get(r)
    if (b === undefined) named.set(r, (b = batches?.[sampleLabel(r)] ?? ''))
    return b
  }

  const { slices, comparisons, cmpCond, contextDims } = compareSlices(input)
  const raw: RawStatRow[] = []
  const samStats: Array<SamGene | undefined> = []
  const groupSizes = new Set<number>()
  slices.forEach(({ grp, denSlice, label, rep }, si) => {
    const coverage = [grp, denSlice].map((group) => replicateCoverage(group, sampleOf, statValue))
    for (const group of coverage) groupSizes.add(group.total)
    const numAgg = grp.map((r) => ({ uniqID: r.uniqID, value: statValue(r) }))
    const denAgg = denSlice.map((r) => ({ uniqID: r.uniqID, value: statValue(r) }))
    const welch = welchTTest(numAgg, denAgg, transformed)
    // With batches, the test blocks on them (the batch a term of its model — batch.ts).
    const res = batches
      ? blockedTTest(
          grp.map((r) => ({ uniqID: r.uniqID, value: statValue(r), batch: batchOf(r) })),
          denSlice.map((r) => ({ uniqID: r.uniqID, value: statValue(r), batch: batchOf(r) })),
          transformed,
          welch
        )
      : welch
    const samRes = sam
      ? samTest(grp.map(samValue), denSlice.map(samValue), {
          s0: threshold.samS0 ?? SAM_S0,
          permutations: threshold.permutations ?? SAM_PERMUTATIONS,
          byGroup: groupConditions.length > 0,
          seed: si + 1
        })
      : undefined
    for (const w of res) {
      const s = samRes?.get(w.uniqID)
      samStats.push(s)
      const row: RawStatRow = {
        uniqID: w.uniqID,
        coverage: minimumCoverage(coverage, w.uniqID),
        cmp_cond: cmpCond,
        comparison: label,
        mean1: w.mean1,
        mean2: w.mean2,
        sd1: w.sd1,
        sd2: w.sd2,
        log2FC: w.log2FC,
        // SAM reports the pooled t-test its d moderates, so the volcano and its boundary agree.
        pVal: samRes ? (s?.pVal ?? NaN) : w.pVal,
        fcSE: w.fcSE
      }
      for (const c of contextDims) setCond(row, c, condValue(rep, c))
      raw.push(row)
    }
  })

  const rows = finaliseCompare(raw, threshold)
  const replicateGroupSize = groupSizes.size === 1 ? [...groupSizes][0] : undefined
  if (!sam) return { rows, comparisons, threshold, replicateGroupSize }
  // SAM: q is the permutation q-value (not BH), and the calls follow from it.
  return {
    rows: rows.map((r, i) => {
      const s = samStats[i]
      const q = s && Number.isFinite(s.q) ? -Math.log10(Math.max(s.q, 1e-300)) : null
      const row: CompareResultRow = {
        ...r,
        pQ: q,
        ...(s
          ? {
              sam: {
                d: s.d,
                df: s.df,
                ...(s.incomplete
                  ? {
                      incomplete: true,
                      rawPGate: Number.isFinite(s.rawPGate)
                        ? -Math.log10(Math.max(s.rawPGate!, 1e-300))
                        : null
                    }
                  : null)
              }
            }
          : null)
      }
      return { ...row, ...classifyCompareRow(row, threshold) }
    }),
    comparisons,
    threshold,
    replicateGroupSize
  }
}
