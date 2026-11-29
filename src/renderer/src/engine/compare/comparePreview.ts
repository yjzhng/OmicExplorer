/**
 * An explicit comparison's dry run (previewCompare) for the config dialog: the num | den labels,
 * the context split and any warnings, without running a test.
 */
import { condValue, groupRowsBy, numValue, valEq } from './compare'
import { axisModelFor, treatedLevel } from '../curves/axisModel'
import {
  type CompareInput,
  type ConditionKey,
  condLabel,
  type CondSelector,
  type StandardRow
} from '../types'
import { denLevels, pinned, selectorMatch } from './compareSelectors'
import { axisValueLabel, compareLayout } from './compareExplicit'
import { controlIsBaseline } from './curveFitRun'

/** A dry-run summary of what an explicit comparison would produce, for the config dialog:
 *  the distinct num|den labels, the context/faceting split, and any warnings — no stats. */
export interface ComparePreview {
  /** distinct numerator|denominator axis labels */
  labels: string[]
  /** table headers: ['numerator','denominator', ...facet/context dims] */
  columns: string[]
  /** table body, one row per context group actually run (aligned to `columns`) */
  rows: string[][]
  /** conditions faceting the numerator (context) */
  facets: ConditionKey[]
  /** of the facets, which are matched like-for-like on the denominator */
  matched: ConditionKey[]
  /** facets the denominator is invariant on (its single slice serves every numerator level) */
  invariant: ConditionKey[]
  /** number of (context × axis-value) groups that yield a non-empty comparison */
  groups: number
  /** problems that make the configuration invalid (block applying it) */
  warnings: string[]
  /** informational — e.g. context groups skipped for lack of a denominator partner */
  notes: string[]
  /** curve fits: the control (denominator) is not a baseline for the curve's axis — its samples
   *  are treated (see controlIsBaseline), so it is valid only as a background treatment */
  controlTreated?: boolean
}

/** Dry-run the grouping of an explicit comparison (no t-tests) for live config feedback. */
export function previewCompare(input: CompareInput): ComparePreview {
  const { num, den, activeConditions: active, curveAxis } = input
  const numRows = input.rows.filter((r) => selectorMatch(num, r, active))
  const denRows = input.rows.filter((r) => selectorMatch(den, r, active))
  const anyPin = (sel: CondSelector): boolean => active.some((c) => pinned(sel, c))
  const warnings: string[] = []
  const notes: string[] = []
  if (!anyPin(num)) warnings.push('Numerator is empty — pin at least one condition.')
  if (!anyPin(den)) warnings.push('Denominator is empty — pin at least one condition.')
  if (anyPin(num) && numRows.length === 0) warnings.push('No rows match the numerator selection.')
  if (anyPin(den) && denRows.length === 0) warnings.push('No rows match the denominator selection.')

  const { axisDims, invariantSet, facetDims, groupDims, matchSet } = compareLayout(input, numRows)
  // Several compared conditions are allowed when stated (the dialog flags any confound); inferred
  // from the pins (configs saved before), a t-test stays one-on-one.
  const stated = !!input.compared
  // One reference: the denominator holds a single level of the compared condition.
  for (const c of axisDims)
    if ((den[c]?.length ?? 0) > 1)
      warnings.push(`${c}: the denominator must be one value (it has ${den[c]!.join(', ')}).`)
  // A t-test is one-on-one: exactly one compared condition.
  if (!stated && axisDims.length > 1)
    warnings.push(
      `A comparison is on one condition, but ${axisDims.length} differ between the sides (${axisDims.join(', ')}) — give all but one the same values on both sides.`
    )
  // An axis condition must be DISJOINT between the sides: "A, B vs B" puts B in its own
  // denominator, which isn't a comparison of anything.
  const overlapDims = axisDims.filter((c) => {
    const d = new Set((den[c] ?? []).map(String))
    return (num[c] ?? []).some((v) => d.has(String(v)))
  })
  for (const c of overlapDims) {
    const d = new Set((den[c] ?? []).map(String))
    const shared = (num[c] ?? []).filter((v) => d.has(String(v))).join(', ')
    warnings.push(
      `${c}: ${shared} is on both sides — pick different values for numerator and denominator.`
    )
  }
  // A curve needs doses to fit: more than 4 points with the control, so 4 treated doses (above 0
  // on a log axis; any but 0 on a linear one).
  if (curveAxis) {
    const all: number[] = []
    for (const r of numRows) {
      const d = numValue(r, curveAxis)
      if (d != null) all.push(d)
    }
    const { scale } = axisModelFor(curveAxis, input.axisModel, input.axisScale, all)
    const doses = new Set(all.filter((d) => treatedLevel(scale, d)))
    const atZero = all.some((d) => !treatedLevel(scale, d))
    if (anyPin(num) && doses.size < 4)
      warnings.push(
        `A curve fit needs at least 4 ${condLabel(curveAxis)} levels ${scale === 'log' ? 'above' : 'besides'} 0 in the numerator (it has ${doses.size}).`
      )
    if (atZero)
      notes.push(
        `Numerator samples at ${condLabel(curveAxis)} 0 are left out — the control is the curve's baseline.`
      )
  }
  const controlTreated =
    !!curveAxis &&
    denRows.length > 0 &&
    !controlIsBaseline(
      denRows,
      curveAxis,
      axisModelFor(curveAxis, input.axisModel, undefined, undefined, input.axisBaseline)
    )
  // With a real axis, label by the differing values; with none (degenerate overlap), fall back to
  // each side's full pin list so the string is never blank.
  const hasAxis = axisDims.length > 0
  const pinLabel = (sel: CondSelector): string =>
    active
      .filter((c) => pinned(sel, c))
      .map((c) => (sel[c] as string[]).join('/'))
      .join(' · ')
  // Until BOTH sides are pinned AND differ on some condition there is no comparison to list — an
  // unpinned side matches every row (a table of meaningless "— | —" rows), and identical sides
  // (e.g. drugA vs drugA) are a degenerate overlap, not a comparison — so those count 0 groups,
  // which also lets the dialog grey out a chip that would make the sides identical.
  const defined =
    anyPin(num) &&
    anyPin(den) &&
    (stated ? axisDims.length >= 1 : axisDims.length === 1) &&
    overlapDims.length === 0 &&
    axisDims.every((c) => (den[c]?.length ?? 0) === 1)
  const groups = defined ? groupRowsBy(numRows, groupDims) : new Map<string, StandardRow[]>()
  const labels = new Set<string>()
  const columns = ['comparison', 'numerator', 'denominator', ...facetDims]
  const tableRows: string[][] = []
  let ok = 0
  let emptyDen = 0
  const levels = hasAxis ? denLevels(den, axisDims) : [[]]
  for (const grp of groups.values())
    for (const level of levels) {
      const rep = grp[0]
      const denSlice = denRows.filter(
        (d) =>
          level.every(([c, v]) => valEq(condValue(d, c), v)) &&
          groupDims.every((c) => {
            if (!matchSet.has(c)) return true
            const want = condValue(rep, c)
            return want == null ? condValue(d, c) == null : valEq(condValue(d, c), want)
          })
      )
      const numAxisLabel = hasAxis
        ? axisDims.map((c) => axisValueLabel(c, rep, curveAxis)).join(' · ')
        : pinLabel(num)
      const denAxisLabel = hasAxis ? level.map(([, v]) => v).join(' · ') : pinLabel(den)
      labels.add(`${numAxisLabel || '(num)'} | ${denAxisLabel || '(den)'}`)
      if (denSlice.length === 0) {
        emptyDen++
        continue
      }
      ok++
      // One comparison per context combination: the num|den label, the axis num/den split,
      // then each facet dim's value.
      const num1 = numAxisLabel || '—'
      const den1 = denAxisLabel || '—'
      tableRows.push([
        `${num1} | ${den1}`,
        num1,
        den1,
        ...facetDims.map((c) => String(condValue(rep, c) ?? ''))
      ])
    }
  // Skipped groups are a fact of the data (e.g. one compound measured at fewer doses), not a
  // configuration error — reported, but never blocking. Unless NOTHING runs.
  if (emptyDen > 0 && ok > 0)
    notes.push(
      `${emptyDen} of ${emptyDen + ok} context group(s) skipped — no denominator sample at that combination of matched values.`
    )
  if (emptyDen > 0 && ok === 0)
    warnings.push(
      'No context group has a denominator partner — the two sides share no combination of matched values.'
    )
  // No axis at all (both sides pinned but no condition takes different values) = a degenerate
  // overlap, e.g. "drugA (any dose)" vs "drugA · dose=5". Not a real comparison.
  if (!hasAxis && anyPin(num) && anyPin(den))
    warnings.push(
      'Numerator and denominator don’t differ on any condition — set a different value on some condition to define what’s being compared.'
    )

  const facets = facetDims
  return {
    labels: [...labels],
    columns,
    rows: tableRows,
    facets,
    matched: facets.filter((c) => matchSet.has(c)),
    invariant: facets.filter((c) => invariantSet.has(c)),
    groups: ok,
    warnings,
    notes,
    ...(controlTreated ? { controlTreated } : null)
  }
}
