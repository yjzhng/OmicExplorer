/**
 * The comparison window's condition rows: one SideRow per condition, both sides picked explicitly,
 * with each value chip's look and tooltip (compared, matched like-for-like, partly matched, pooled
 * or skipped). Also the per-side lookups the rows and the matched-on line read — the values a
 * condition can take given a side's other picks, and how each value sits within the other matched
 * conditions' contexts — and a side's name as the rows and warnings say it.
 */
import { type ConditionKey, condLabel, type CondSelector } from '../../../engine'
import type { ChipItem } from '../../../graph/dialogs/ChipSet'
import type { RowRole, SideRow } from '../../../graph/dialogs/SideRows'
import type { SideKey } from '../../../graph/dialogs/sides'
import type { Combo, Side } from './model'
import { styles } from './styles'

/** Values a condition can take on a side, given that side's OTHER picks. */
export function availableIn(
  combos: Combo[],
  active: ConditionKey[],
  sel: CondSelector,
  c: ConditionKey
): Set<string> {
  const seen = new Set<string>()
  for (const combo of combos) {
    let ok = true
    for (const k of active) {
      if (k === c) continue
      const chosen = sel[k]
      if (!chosen || chosen.length === 0) continue
      if (combo[k] === '' || !chosen.includes(combo[k])) {
        ok = false
        break
      }
    }
    if (ok && combo[c] !== '') seen.add(combo[c])
  }
  return seen
}

/** For a matched condition, how each of its values sits within the OTHER matched conditions'
 *  contexts, on one side (`sel`). `byValue` maps value → the context keys (tuple of the other
 *  matched conditions' values) it occurs in; `contexts` is every context key on that side. Drives
 *  the chip look: a value found in every compared context on both sides is fully matched; in some
 *  but not all → partial; in none shared → skipped. A condition with ≤1 value on a side is "fixed"
 *  there (invariant — the other side fans out against that single slice, veh-norm). */
export function contextsIn(
  combos: Combo[],
  active: ConditionKey[],
  sel: CondSelector,
  c: ConditionKey,
  match: ConditionKey[],
  invariantConds: ConditionKey[]
): { byValue: Map<string, Set<string>>; contexts: Set<string> } {
  // Context = the other conditions the engine actually matches on — not pooled ones, nor those
  // it has found invariant on a side (dose on a vehicle), which never take part in matching.
  const invariant = new Set(invariantConds)
  const others = match.filter((k) => k !== c && !invariant.has(k))
  const byValue = new Map<string, Set<string>>()
  const contexts = new Set<string>()
  for (const combo of combos) {
    let ok = true
    for (const k of active) {
      if (k === c) continue
      const chosen = sel[k]
      if (!chosen || chosen.length === 0) continue
      if (combo[k] === '' || !chosen.includes(combo[k])) {
        ok = false
        break
      }
    }
    if (!ok || combo[c] === '') continue
    const ctx = others.map((k) => combo[k]).join('¦')
    contexts.add(ctx)
    let set = byValue.get(combo[c])
    if (!set) byValue.set(combo[c], (set = new Set()))
    set.add(ctx)
  }
  return { byValue, contexts }
}

/** A side's name, as the rows' column heads and the warnings say it. */
export const sideLabelOf = (s: Side, contrast: boolean, curve: boolean): string =>
  s === 'num'
    ? contrast
      ? 'group A'
      : curve
        ? 'treatment'
        : 'numerator'
    : contrast
      ? 'group B'
      : curve
        ? 'control'
        : 'denominator'

/** What the rows are built from: the window's current reading of the two sides. */
export interface SideRowsInput {
  ordered: ConditionKey[]
  /** the conditions the sides differ on (empty until the comparison is live) */
  compared: ConditionKey[]
  /** a curve's axis conditions (empty outside a curve fit) */
  axisConds: ConditionKey[]
  /** a dose × time surface: time is shown as a fixed axis row */
  surface: boolean
  matchOn: ConditionKey[]
  contrast: boolean
  twoWay: boolean
  valsOf: (c: ConditionKey) => string[]
  pickOf: (s: SideKey, c: ConditionKey) => string[]
  availableFor: (side: Side, c: ConditionKey) => Set<string>
  contextsOf: (
    side: Side,
    c: ConditionKey
  ) => { byValue: Map<string, Set<string>>; contexts: Set<string> }
  sideLabel: (s: Side) => string
}

/** One row per condition, both sides picked explicitly (SideRows). */
export function sideRowsOf({
  ordered,
  compared,
  axisConds,
  surface,
  matchOn,
  contrast,
  twoWay,
  valsOf,
  pickOf,
  availableFor,
  contextsOf,
  sideLabel
}: SideRowsInput): SideRow[] {
  const axis = compared
  const live = axis.length > 0
  return ordered.map((c): SideRow => {
    if (surface && c === 'time')
      return {
        cond: c,
        role: 'axis',
        values: { a: [], b: [] },
        picked: { a: [], b: [] },
        fixedText: 'every time point — each against the control at the same time'
      }
    const isAxis = axisConds.includes(c)
    const isCompared = compared.includes(c)
    const role: RowRole = isAxis
      ? 'axis'
      : isCompared
        ? 'compared'
        : matchOn.includes(c)
          ? 'matched'
          : 'pooled'
    const a = pickOf('a', c)
    const b = pickOf('b', c)
    // Context chips show how each value pairs across the sides (as the matched line reads).
    const N = role === 'matched' && live ? contextsOf('num', c) : null
    const D = role === 'matched' && live ? contextsOf('den', c) : null
    const shared = N && D ? [...N.contexts].filter((x) => D.contexts.has(x)) : []
    const availA = availableFor('num', c)
    const availB = availableFor('den', c)
    const chip = (s: SideKey, v: string, on: boolean): Partial<ChipItem> => {
      const avail = (s === 'a' ? availA : availB).has(v)
      if (!on)
        return avail
          ? { title: `Add ${condLabel(c)} ${v} to the ${sideLabel(s === 'a' ? 'num' : 'den')}` }
          : {
              disabled: true,
              title: `Not present with the ${sideLabel(s === 'a' ? 'num' : 'den')}’s other picks`
            }
      if (role === 'pooled')
        return {
          look: styles.valChipIdle,
          title: 'Kept, pooled with the rest — click to leave out'
        }
      if (role === 'matched') {
        if (!N || !D) return { look: styles.valChipIdle, title: 'Kept — click to leave out' }
        const nC = N.byValue.get(v) ?? new Set<string>()
        const dC = D.byValue.get(v) ?? new Set<string>()
        const paired = shared.filter((x) => nC.has(x) && dC.has(x))
        if (paired.length === 0)
          return {
            look: styles.valChipIdle,
            title: `No matching sample pair at ${condLabel(c)} = ${v} in any context — skipped`
          }
        if (paired.length < shared.length)
          return {
            look: styles.valChipPartial,
            title: `${condLabel(c)} = ${v} is compared in ${paired.length} of ${shared.length} contexts — missing on a side in the rest`
          }
        return {
          look: styles.valChipIncluded,
          title: 'Matched like-for-like — click to leave out'
        }
      }
      // Compared / axis: the accent pick; a value on both sides of a compared condition warns.
      const twice = isCompared && a.includes(v) && b.includes(v)
      return twice
        ? { title: 'On both sides — a value can’t be compared against itself' }
        : { title: 'Picked — click to leave out' }
    }
    const note: Partial<Record<SideKey, string>> = {}
    if (a.length === 0) note.a = 'pick at least one'
    if (b.length === 0) note.b = 'pick at least one'
    else if (isCompared && !contrast && !twoWay && b.length > 1) note.b = 'pick one reference value'
    return {
      cond: c,
      role,
      values: { a: valsOf(c), b: valsOf(c) },
      picked: { a, b },
      match: isAxis
        ? undefined
        : isCompared
          ? {
              on: false,
              disabled: true,
              title: 'Compared — the sides differ here. Make them the same to use it as context.'
            }
          : {
              on: role === 'matched',
              title:
                role === 'matched'
                  ? 'Matched like-for-like — switch off to pool its values'
                  : 'Pooled — switch on to match like-for-like'
            },
      chip,
      note
    }
  })
}
