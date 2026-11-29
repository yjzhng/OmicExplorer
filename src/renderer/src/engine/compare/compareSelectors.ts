/**
 * An explicit comparison's two sides as its selectors define them: which rows a numerator or
 * denominator selection takes, how each active condition is used (pinned, faceted, matched like
 * for like, or invariant on the denominator — classifyConditions), and the denominator's baseline
 * as text.
 */
import { condValue, valEq } from './compare'
import {
  type CompareInput,
  type ConditionKey,
  condLabel,
  type CondSelector,
  condsIn,
  isNumericCond,
  type NumericConds,
  orderConds,
  type StandardRow
} from '../types'

// ── explicit comparison: numerator vs denominator cond-value selections ───────
// One unified path that subsumes direct and veh_norm. Nothing is inferred from names or dose:
// the two sides are exactly what the selectors say, and the `match` set (not a hardcoded
// dose-exclusion) decides which conditions the denominator must line up on.

export const pinned = (sel: CondSelector, c: ConditionKey): boolean =>
  Array.isArray(sel[c]) && (sel[c] as string[]).length > 0

/** Row passes a selector when, for every pinned condition, its value is one of the chosen. */
export function selectorMatch(sel: CondSelector, r: StandardRow, active: ConditionKey[]): boolean {
  for (const c of active) {
    if (!pinned(sel, c)) continue
    const v = condValue(r, c)
    if (!(sel[c] as string[]).some((want) => valEq(v, want))) return false
  }
  return true
}

const sameSet = (a?: string[], b?: string[]): boolean => {
  const A = new Set((a ?? []).map(String))
  const B = new Set((b ?? []).map(String))
  return A.size === B.size && [...A].every((x) => B.has(x))
}

/** The conditions the denominator is matched on, like-for-like: the caller's match list, plus
 *  any condition pinned to the same values on both sides (each value its own group, against its
 *  own slice — e.g. every compound against its own dose 0), minus the axis (it defines the
 *  comparison, not the context) and conditions the denominator is invariant on (nothing there to
 *  match). Except in a curve fit against its own axis's level (dose 0): there a group's control is
 *  its own level 0 or none, so the conditions pinned alike stay matched even where the
 *  denominator holds one value — a compound without a dose 0 is skipped, not given another's. */
export function matchedConds(
  input: CompareInput,
  axisSet: Set<ConditionKey>,
  invariantSet: Set<ConditionKey>
): Set<ConditionKey> {
  const { num, den, curveAxis } = input
  // A pooled condition is merged on both sides — never matched, even when picked alike on both
  // (a value left out of a pooled condition pins the same kept list on each side).
  const pool = new Set(input.pool ?? [])
  const alike = input.activeConditions.filter(
    (c) => !pool.has(c) && pinned(num, c) && pinned(den, c) && sameSet(num[c], den[c])
  )
  const ownLevel = !!curveAxis && pinned(den, curveAxis)
  return new Set(
    [...input.match, ...alike].filter(
      (c) =>
        !pool.has(c) && !axisSet.has(c) && (!invariantSet.has(c) || (ownLevel && alike.includes(c)))
    )
  )
}

/** The distinct values condition `c` takes among the rows matching `sel` (which must not pin `c`). */
function valuesOf(
  rows: StandardRow[],
  sel: CondSelector,
  c: ConditionKey,
  active: ConditionKey[]
): Set<string> {
  const seen = new Set<string>()
  for (const r of rows) {
    const v = condValue(r, c)
    if (v == null || v === '') continue
    if (selectorMatch(sel, r, active)) seen.add(String(v))
  }
  return seen
}

/** How each condition takes part in an explicit comparison. */
export interface ConditionRoles {
  /** the compared condition(s): pinned on both sides with different values, and a genuine choice
   *  on both sides. A t-test is one-on-one, so more than one here is a configuration error. */
  axis: ConditionKey[]
  /** conditions with a single possible value on one side (e.g. dose on a vehicle that only exists
   *  at 0): not a condition there, so never matched — the other side still fans out over it and
   *  the invariant side's one slice serves every level. */
  invariant: ConditionKey[]
}

/**
 * Classify the active conditions for a num/den selection (see ConditionRoles). Everything not
 * listed is ordinary context, matched like-for-like.
 *
 * A condition is a *candidate* axis when both sides pin it with different values. A candidate is
 * the axis only if it's a real choice on BOTH sides — more than one value available there; a
 * candidate forced to one value on a side (dmso only ever at dose 0) is invariant, not compared.
 * "Available" is judged with the side's pins on conditions already decided (in the canonical
 * cell → cmpd → dose → time order, identity-like before covariate-like) and on non-candidates,
 * never on later candidates — otherwise a filter pin (dose = 20 on the drug side) would make the
 * compound look forced, and in data where vehicle ⇔ dose 0 the two are indistinguishable.
 */
export function classifyConditions(
  rows: StandardRow[],
  num: CondSelector,
  den: CondSelector,
  active: ConditionKey[],
  /** the conditions the user set to compared (the Compare dialog states them); absent = inferred
   *  from the pins (both sides pinned with different values), as configs saved before it were */
  compared?: ConditionKey[]
): ConditionRoles {
  // Hierarchy order (cell → cmpd → dose → time, then the custom conditions): which condition is
  // judged first decides which one reads as the comparison axis when several could.
  const ordered = orderConds(active)
  // Stated, a compared condition is a candidate whatever its pins: a shared context condition with
  // values left out (num 8h, 24h · den 0h) differs on both sides but is NOT compared. Either way a
  // candidate the data force to one value on a side (DMSO only at dose 0) is invariant, not the axis.
  const candidate = new Set(
    compared
      ? ordered.filter((c) => compared.includes(c))
      : ordered.filter((c) => pinned(num, c) && pinned(den, c) && !sameSet(num[c], den[c]))
  )
  const axis: ConditionKey[] = []
  const invariant: ConditionKey[] = []
  const decided = new Set<ConditionKey>()
  for (const c of ordered) {
    // Pins that count when judging `c`: never its own; for a candidate, only decided axes and
    // non-candidates; for context, every other pin (the side's actual slice).
    const keep = (k: ConditionKey): boolean =>
      k !== c && (!candidate.has(c) || !candidate.has(k) || decided.has(k))
    const restrict = (sel: CondSelector): CondSelector => {
      const out: CondSelector = {}
      for (const k of ordered) if (keep(k) && pinned(sel, k)) out[k] = sel[k]
      return out
    }
    const nA = valuesOf(rows, restrict(num), c, ordered)
    const dA = valuesOf(rows, restrict(den), c, ordered)
    if (nA.size === 0 && dA.size === 0) continue // absent from the data
    if (candidate.has(c)) {
      if (nA.size > 1 && dA.size > 1) {
        axis.push(c)
        decided.add(c)
      } else invariant.push(c)
      continue
    }
    const nInv = nA.size <= 1
    const dInv = dA.size <= 1
    // Single on one side (or both, with different values) → can't be matched. Both single and
    // equal is plain shared context (matching is trivially satisfied).
    if ((nInv || dInv) && !(nInv && dInv && [...nA][0] === [...dA][0])) invariant.push(c)
  }
  return { axis, invariant }
}

/** Every combination of the denominator's pinned axis values — each is its own reference level
 *  (no pooling: "A vs C, D" runs A|C and A|D). One entry with no axis. */
export function denLevels(
  den: CondSelector,
  axisDims: ConditionKey[]
): Array<Array<[ConditionKey, string]>> {
  let combos: Array<Array<[ConditionKey, string]>> = [[]]
  for (const c of axisDims) {
    const vals = (den[c] ?? []) as string[]
    combos = combos.flatMap((prefix) =>
      vals.map((v) => [...prefix, [c, v] as [ConditionKey, string]])
    )
  }
  return combos
}

/**
 * A curve's baseline in words, from its baseline samples (`ctl`) against its own (`grp`): each of
 * compound and the dataset's numeric conditions (`numeric`: dose, time, any declared numeric) the
 * baseline holds one value of that the curve doesn't share — what's matched to the curve isn't
 * said. "DMSO · dose 0", "dose 0 · time 60", "time 0"; '' if nothing.
 */
export function baselineText(
  ctl: readonly StandardRow[],
  grp: readonly StandardRow[],
  numeric: NumericConds
): string {
  const one = (rows: readonly StandardRow[], c: ConditionKey): string | null => {
    const vs = new Set(rows.map((r) => String(condValue(r, c) ?? '')))
    return vs.size === 1 ? [...vs][0] : null
  }
  const parts: string[] = []
  const conds: ConditionKey[] = ['cmpd', ...condsIn(ctl).filter((c) => isNumericCond(c, numeric))]
  for (const c of conds) {
    const b = one(ctl, c)
    if (b == null || b === '' || one(grp, c) === b) continue
    parts.push(c === 'cmpd' ? b : `${condLabel(c)} ${b}`)
  }
  return parts.join(' · ')
}
