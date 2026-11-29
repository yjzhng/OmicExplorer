/**
 * The comparison window's pure pieces: the distinct condition-tuples (combos) the value chips are
 * built from, the side-selector helpers, and the Contrast preview / summary — the intra-dataset
 * analogue of the engine's `previewCompare`, also used by the Contrast tile's status line.
 */
import {
  type ComparePreview,
  type ConditionKey,
  condLabel,
  type CondSelector,
  condsIn,
  condValue,
  orderConds,
  type StandardRow
} from '../../../engine'

export type Analysis = 'compare' | 'anova' | 'curve_fit'
/** The curve-axis switch's dose × time entry (not a condition key). */
export const SURFACE = '\u0000surface'

export type Side = 'num' | 'den'

export type Combo = Record<ConditionKey, string>

/** The live preview beneath the rows: the engine's `previewCompare`, or `previewContrast` below. */
export type Preview = ComparePreview | ReturnType<typeof previewContrast>

/** Distinct condition-tuples ('' = absent) from the upstream table — the small "sample space"
 *  the value chips are derived from (far smaller than the gene×sample rows). */
export function combosOf(rows: StandardRow[]): Combo[] {
  const seen = new Set<string>()
  const out: Combo[] = []
  // Every condition the rows carry, custom ones included — a combo that left one out would merge
  // distinct sample groups and hide their values from the chips below.
  const conds = condsIn(rows)
  for (const r of rows) {
    const rec = {} as Combo
    for (const c of conds) {
      const v = condValue(r, c)
      rec[c] = v == null || v === '' ? '' : String(v)
    }
    const key = conds.map((c) => rec[c]).join('|')
    if (seen.has(key)) continue
    seen.add(key)
    out.push(rec)
  }
  return out
}

/** Does a row satisfy every pinned condition of a side's selector (unpinned conditions are free)? */
function rowMatchesSel(
  r: Record<ConditionKey, unknown>,
  sel: CondSelector,
  active: ConditionKey[]
): boolean {
  return active.every((c) => {
    const want = sel[c]
    if (!want || want.length === 0) return true
    const v = condValue(r as never, c)
    return v != null && v !== '' && want.map(String).includes(String(v))
  })
}

const pinnedOn = (sel: CondSelector, c: ConditionKey): boolean => (sel[c]?.length ?? 0) > 0
export const sameSetOf = (x?: string[], y?: string[]): boolean => {
  const a = new Set((x ?? []).map(String))
  const b = new Set((y ?? []).map(String))
  return a.size === b.size && [...a].every((v) => b.has(v))
}

/** Contrast preview: split the rows into the two explicit selections, join on the match context,
 *  and report how many genes pair per context group (the Contrast analogue of `previewCompare`). */
export function previewContrast(
  rows: StandardRow[],
  num: CondSelector,
  den: CondSelector,
  match: ConditionKey[],
  active: ConditionKey[],
  axis: ConditionKey[]
): {
  groups: number
  columns: string[]
  rows: string[][]
  matched: ConditionKey[]
  pooled: ConditionKey[]
  warnings: string[]
} {
  const pinned = (sel: CondSelector): boolean => active.some((c) => (sel[c]?.length ?? 0) > 0)
  const warnings: string[] = []
  const defined = pinned(num) && pinned(den)
  if (!defined) warnings.push('Pin at least one value on each side (group A and group B).')
  // No table until both groups are pinned — an unpinned side matches everything and would list
  // "— vs —" rows (the comparison dialog likewise shows nothing until it's configured).
  const recs = defined ? (rows as unknown as Record<ConditionKey, unknown>[]) : []
  const A = recs.filter((r) => rowMatchesSel(r, num, active))
  const B = recs.filter((r) => rowMatchesSel(r, den, active))
  // Only align on match dims both sides actually carry.
  const has = (r: Record<ConditionKey, unknown>, c: ConditionKey): boolean => {
    const v = condValue(r as never, c)
    return v != null && v !== ''
  }
  const ctx = match.filter((c) => A.some((r) => has(r, c)) && B.some((r) => has(r, c)))
  const ctxKey = (r: Record<ConditionKey, unknown>): string =>
    ctx.map((c) => String(condValue(r as never, c) ?? '')).join('¦')
  const group = (src: Record<ConditionKey, unknown>[]): Map<string, Set<string>> => {
    const m = new Map<string, Set<string>>()
    for (const r of src) {
      const k = ctxKey(r)
      let s = m.get(k)
      if (!s) m.set(k, (s = new Set()))
      s.add(String((r as { uniqID?: unknown }).uniqID ?? ''))
    }
    return m
  }
  const aG = group(A)
  const bG = group(B)
  const ctxKeys = [...aG.keys()].filter((k) => bG.has(k))
  // Group names: the values pinned on the contrasted axis (every pinned condition if none differs).
  const nameOf = (sel: CondSelector): string => {
    const on = axis.length ? axis : active.filter((c) => (sel[c]?.length ?? 0) > 0)
    const parts = on.map((c) => (sel[c] ?? []).join('+')).filter(Boolean)
    return parts.join(' · ') || '—'
  }
  const nameA = nameOf(num)
  const nameB = nameOf(den)
  // The '' column is a UI-only "vs" between the two groups (rendered muted by the table).
  const columns = ['group A', '', 'group B', ...ctx.map(condLabel), 'paired genes']
  const tableRows: string[][] = ctxKeys.map((k) => {
    const aSet = aG.get(k)!
    const bSet = bG.get(k)!
    let n = 0
    for (const g of aSet) if (bSet.has(g)) n++
    return [
      nameA,
      'vs',
      nameB,
      ...(ctx.length ? k.split('¦') : []),
      `${n} (${aSet.size} vs ${bSet.size})`
    ]
  })
  if (pinned(num) && pinned(den) && ctxKeys.length === 0)
    warnings.push('No genes pair across the two sides with the current match context.')
  const pooled = active.filter((c) => !ctx.includes(c))
  return { groups: ctxKeys.length, columns, rows: tableRows, matched: ctx, pooled, warnings }
}

/** For the Contrast tile's status line: how many contrasts an intra-dataset config yields, the
 *  conditions it contrasts on, and the two group names the preview table shows. */
export function contrastSummary(
  rows: StandardRow[],
  num: CondSelector,
  den: CondSelector,
  match: ConditionKey[],
  active: ConditionKey[]
): { groups: number; axis: ConditionKey[]; nameA: string; nameB: string } | null {
  const axis = orderConds(active).filter(
    (c) => pinnedOn(num, c) && pinnedOn(den, c) && !sameSetOf(num[c], den[c])
  )
  const p = previewContrast(rows, num, den, match, active, axis)
  if (p.warnings.length > 0) return null
  const first = p.rows[0]
  return { groups: p.groups, axis, nameA: first?.[0] ?? '—', nameB: first?.[2] ?? '—' }
}
