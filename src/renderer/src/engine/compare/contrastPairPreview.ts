/**
 * A paired Contrast's dry run (previewContrastPair): what the two sides would align on — each
 * condition's values on either side, the conditions still needing a slice picked, and one table
 * row per context group — for the selector window, before anything is run.
 */
import { type ConditionKey, condLabel, condsIn } from '../types'
import {
  applyFix,
  type ContrastSideRow,
  csval,
  numAware,
  type PairFix,
  sliceSuffix,
  unpinnedConditions,
  valueSet
} from './contrastPair'

/** How one condition's values line up across the two sides of a PAIRED contrast (drives the
 *  selector's chip colours): `both` pair, `onlyA`/`onlyB` never will; `a`/`b` are each side's
 *  full value lists (for pinning a slice when the condition isn't matched). */
export interface PairValueAlignment {
  both: string[]
  onlyA: string[]
  onlyB: string[]
  a: string[]
  b: string[]
}

export interface ContrastPairPreview {
  /** every condition with values on either side (matchable when on both) */
  conditions: ConditionKey[]
  /** conditions both sides carry — the candidates to match on */
  candidates: ConditionKey[]
  /** per condition, how its values align across the sides */
  values: Partial<Record<ConditionKey, PairValueAlignment>>
  /** unmatched conditions still needing one slice picked on a side (blocks the run) */
  unpinned: { cond: ConditionKey; side: 'a' | 'b' }[]
  /** the requested match dims both sides actually carry (what the run aligns on) */
  matched: ConditionKey[]
  /** context groups (one per combination of matched values present on both sides) */
  groups: number
  columns: string[]
  /** one row per context group: dataset A (name · fixed slices), "vs", dataset B, its matched
   *  values, then "paired (A genes vs B genes)" */
  rows: string[][]
  warnings: string[]
}

/** Dry run of a paired contrast: what would align, and the context groups it would produce. */
export function previewContrastPair(
  rawA: ContrastSideRow[],
  rawB: ContrastSideRow[],
  match: ConditionKey[],
  labels: { a: string; b: string } = { a: 'A', b: 'B' },
  fix: PairFix = { a: {}, b: {} }
): ContrastPairPreview {
  const conditions = condsIn([...rawA, ...rawB]).filter(
    (c) => valueSet(rawA, c).size > 0 || valueSet(rawB, c).size > 0
  )
  const candidates = conditions.filter(
    (c) => valueSet(rawA, c).size > 0 && valueSet(rawB, c).size > 0
  )
  // Alignment is reported on the RAW sides (so the selector can show every value to pin); the
  // groups below use the fixed slices.
  const values: ContrastPairPreview['values'] = {}
  for (const c of conditions) {
    const a = valueSet(rawA, c)
    const b = valueSet(rawB, c)
    values[c] = {
      both: [...a].filter((v) => b.has(v)).sort(numAware),
      onlyA: [...a].filter((v) => !b.has(v)).sort(numAware),
      onlyB: [...b].filter((v) => !a.has(v)).sort(numAware),
      a: [...a].sort(numAware),
      b: [...b].sort(numAware)
    }
  }
  const matched = match.filter((c) => candidates.includes(c))
  const sideA = applyFix(rawA, fix.a, matched)
  const sideB = applyFix(rawB, fix.b, matched)
  const unpinned = unpinnedConditions(sideA, sideB, matched)
  // Context groups: one per combination of matched values, counting genes per side and paired.
  const ctxKey = (r: ContrastSideRow): string =>
    matched.map((c) => String(csval(r, c) ?? '')).join('¦')
  const genesBy = (rows: ContrastSideRow[]): Map<string, Set<string>> => {
    const m = new Map<string, Set<string>>()
    for (const r of rows) {
      const k = ctxKey(r)
      let s = m.get(k)
      if (!s) m.set(k, (s = new Set()))
      s.add(r.uniqID)
    }
    return m
  }
  const A = genesBy(sideA)
  const B = genesBy(sideB)
  const keys = [...new Set([...A.keys(), ...B.keys()])].sort(numAware)
  // Unmatched conditions are pinned per side: the slice becomes part of the dataset's name
  // ("KO vs WT (dose 5)") so the table states exactly which slices are contrasted.
  const fixedConds = conditions.filter((c) => !matched.includes(c))
  const nameA = `${labels.a}${sliceSuffix(sideA, fixedConds)}`
  const nameB = `${labels.b}${sliceSuffix(sideB, fixedConds)}`
  const rows: string[][] = []
  let paired = 0
  for (const k of keys) {
    const a = A.get(k)
    const b = B.get(k)
    if (!a || !b) continue // present on one side only — nothing to pair there
    let n = 0
    for (const g of a) if (b.has(g)) n++
    paired += n
    rows.push([
      nameA,
      'vs',
      nameB,
      ...(matched.length ? k.split('¦') : []),
      `${n} (${a.size} vs ${b.size})`
    ])
  }
  // The '' column is a UI-only "vs" between the two datasets (rendered muted by the table).
  const columns = ['dataset A', '', 'dataset B', ...matched.map(condLabel), 'paired genes']
  const warnings: string[] = []
  for (const u of unpinned)
    warnings.push(
      `Pick one ${u.cond} on ${u.side === 'a' ? labels.a : labels.b} — or match on it. Values are never pooled across a condition.`
    )
  if (rows.length === 0)
    warnings.push('The two datasets share no combination of the matched values.')
  else if (paired === 0) warnings.push('No gene is present on both sides in any context group.')
  return {
    conditions,
    candidates,
    values,
    unpinned,
    matched,
    groups: rows.length,
    columns,
    rows,
    warnings
  }
}
