/**
 * What the comparison window says about the current picks: the role-level warnings the engine
 * can't see (it only gets selectors), the two-way ANOVA's factor check, and the "matched on … ·
 * fixed … in …" line shown once the comparison is fully defined.
 */
import {
  type ConditionKey,
  condLabel,
  type CondSelector,
  crossPairs,
  type previewFactorAnova
} from '../../../engine'
import type { SideKey } from '../../../graph/dialogs/sides'
import type { Preview, Side } from './model'

const list = (cs: ConditionKey[]): string => cs.map(condLabel).join(' and ')

/** Role-level problems the engine can't see (it only gets selectors). */
export function roleWarningsOf({
  ordered,
  surface,
  curve,
  contrast,
  twoWay,
  numericConds,
  nonAxis,
  compared,
  refAxis,
  controlTreated,
  background,
  valsOf,
  pickOf,
  sideLabel
}: {
  ordered: ConditionKey[]
  surface: boolean
  curve: boolean
  contrast: boolean
  twoWay: boolean
  numericConds: ConditionKey[]
  /** the compared conditions other than a curve's axis */
  nonAxis: ConditionKey[]
  compared: ConditionKey[]
  refAxis: ConditionKey
  controlTreated: boolean
  background: boolean
  valsOf: (c: ConditionKey) => string[]
  pickOf: (s: SideKey, c: ConditionKey) => string[]
  sideLabel: (s: Side) => string
}): string[] {
  const roleWarnings: string[] = []
  for (const c of ordered) {
    if ((surface && c === 'time') || valsOf(c).length === 0) continue
    for (const s of ['a', 'b'] as const)
      if (pickOf(s, c).length === 0)
        roleWarnings.push(
          `${condLabel(c)}: pick at least one value for the ${sideLabel(s === 'a' ? 'num' : 'den')}.`
        )
  }
  if (curve) {
    if (numericConds.length === 0)
      roleWarnings.push('A curve fit needs a numeric condition (dose or time) to run over.')
    else if (nonAxis.length > 1)
      roleWarnings.push(
        `The treatment and the control differ on ${list(nonAxis)} — a curve’s control differs on one condition (usually the compound). Make the others the same on both sides.`
      )
    else if (compared.length === 0)
      roleWarnings.push(
        `Pick the control: another compound, or one ${condLabel(refAxis)} level of the treatments’ own.`
      )
  } else if (contrast) {
    if (compared.length === 0)
      roleWarnings.push('Make the two groups differ on at least one condition.')
  } else if (!twoWay) {
    if (compared.length === 0)
      roleWarnings.push(
        'Make the two sides differ on the condition to compare — narrow the numerator or the denominator.'
      )
    else if (compared.length > 1)
      roleWarnings.push(
        `A t-test compares one condition — the sides differ on ${list(compared)}. Make all but one the same on both sides.`
      )
  }
  // One reference value: a t-test's denominator, a curve's control, per compared condition.
  if (!contrast && !twoWay)
    for (const c of compared)
      if (pickOf('b', c).length > 1)
        roleWarnings.push(`${condLabel(c)}: pick one ${sideLabel('den')} value.`)
  // A value can't be compared against itself.
  for (const c of compared) {
    const both = pickOf('a', c).filter((v) => pickOf('b', c).includes(v))
    if (both.length && pickOf('b', c).length > 0)
      roleWarnings.push(
        `${condLabel(c)}: ${both.join(', ')} ${both.length === 1 ? 'is' : 'are'} on both sides — a value can’t be compared against itself.`
      )
  }
  if (controlTreated && !background)
    roleWarnings.push(
      'The control is a treated sample, not the vehicle. A curve starts from its control, so this is only valid as a background treatment (the treatments added on top of it) — confirm below, or pick the vehicle.'
    )
  return roleWarnings
}

/** Two-way ANOVA needs exactly two compared conditions (two factors). Each factor may carry
 *  MULTIPLE numerator and/or denominator levels — every numerator × denominator level pair runs
 *  as its own 2×2 interaction. Cheap to compute inline (≤4 conditions), so no memo. */
export function twoWayCheckOf(
  axis: ConditionKey[],
  num: CondSelector,
  den: CondSelector
): { warnings: string[]; ok: boolean } {
  const warnings: string[] = []
  if (axis.length !== 2)
    warnings.push(
      `2-way ANOVA needs the sides to differ on two conditions (the two factors)${axis.length ? ` — they differ on ${list(axis)}` : ''}.`
    )
  for (const c of axis) {
    if (crossPairs(num[c] ?? [], den[c] ?? []).length === 0)
      warnings.push(
        `Factor “${condLabel(c)}”: pick at least one numerator and one denominator level.`
      )
  }
  return { warnings, ok: axis.length === 2 && warnings.length === 0 }
}

/** The result line under the rows: the context the comparison is matched on (the engine's view in
 *  either mode) and the conditions fixed on a side. */
export function matchedLineOf({
  twoWay,
  twoWayView,
  preview,
  contrast,
  curve,
  contextsOf
}: {
  twoWay: boolean
  twoWayView: ReturnType<typeof previewFactorAnova> | null
  preview: Preview
  contrast: boolean
  curve: boolean
  contextsOf: (side: Side, c: ConditionKey) => { byValue: Map<string, Set<string>> }
}): string {
  // The context the comparison is matched on — the engine's view in either mode.
  const matchedOn = twoWay ? (twoWayView?.context ?? []) : preview.matched
  const fixed = twoWay ? (twoWayView?.fixed ?? []) : 'invariant' in preview ? preview.invariant : []
  // Which side each fixed condition is fixed on (its single slice serves every level of
  // the other side): the side with ≤1 value. Two-way has no sides, so just "fixed in".
  const sideName = (s: Side): string =>
    s === 'num'
      ? contrast
        ? 'group A'
        : curve
          ? 'treatments'
          : 'numerator'
      : contrast
        ? 'group B'
        : curve
          ? 'control'
          : 'denominator'
  // Nothing to match (the compared condition is the only one that varies, or the
  // rest are fixed): say nothing about matching rather than "matched on —".
  const parts: string[] = matchedOn.length
    ? [`matched on ${matchedOn.map(condLabel).join(', ')}`]
    : []
  if (fixed.length > 0) {
    if (twoWay) parts.push(`fixed in ${fixed.map(condLabel).join(', ')}`)
    else {
      const bySide = new Map<Side | 'both', ConditionKey[]>()
      for (const c of fixed) {
        const n = contextsOf('num', c).byValue.size
        const d = contextsOf('den', c).byValue.size
        const s: Side | 'both' = d <= 1 && n > 1 ? 'den' : n <= 1 && d > 1 ? 'num' : 'both'
        bySide.set(s, [...(bySide.get(s) ?? []), c])
      }
      for (const [s, conds] of bySide)
        parts.push(
          s === 'both'
            ? `fixed in ${conds.map(condLabel).join(', ')}`
            : `fixed ${sideName(s)} in ${conds.map(condLabel).join(', ')}`
        )
    }
  }
  return parts.length ? parts.join(' · ') : 'no other condition to match on'
}
