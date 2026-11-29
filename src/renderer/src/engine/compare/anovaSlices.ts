/**
 * The n-way ANOVA's slicing: each row's design cell, the context slices (every non-factor
 * condition matched like for like) with their cells' rows, the layout a preview shows, and each
 * term's degrees of freedom on a set of cells.
 */
import { condValue, valEq } from './compare'
import type { ConditionKey, StandardRow } from '../types'
import type { AnovaFactor, AnovaInput, AnovaTerm, SharedBaseline } from './anova'
import { basisOf, buildDesign } from './anovaDesign'

// ── slicing ──────────────────────────────────────────────────────────────────────────────────

const levelOf = (factors: AnovaFactor[], r: StandardRow): number[] | null => {
  const cell: number[] = []
  for (const f of factors) {
    const v = condValue(r, f.condition)
    const k = f.levels.findIndex((l) => valEq(v, l))
    if (k < 0) return null
    cell.push(k)
  }
  return cell
}

/** The rows of each context slice: every non-factor condition matched like-for-like, except that a
 *  cell is never matched on a condition it's invariant on (its one value serves every slice). The
 *  slices are the contexts of the cells that vary on the most of them. */
export function slicesOf(input: AnovaInput): {
  slices: Array<{ rep: StandardRow; cellRows: Map<string, StandardRow[]> }>
  context: ConditionKey[]
  fixed: ConditionKey[]
} {
  const { factors, activeConditions, num, den } = input
  const factorConds = new Set(factors.map((f) => f.condition))
  // context inclusion filters: a non-factor condition pinned alike on both sides
  const filters =
    num && den
      ? activeConditions.filter(
          (c) => !factorConds.has(c) && (num[c]?.length ?? 0) > 0 && (den[c]?.length ?? 0) > 0
        )
      : []
  const rows = input.rows.filter(
    (r) =>
      filters.every((c) => (num![c] as string[]).some((v) => valEq(condValue(r, c), v))) &&
      levelOf(factors, r) != null
  )
  const ctx = activeConditions.filter(
    (c) =>
      !factorConds.has(c) && rows.some((r) => condValue(r, c) != null && condValue(r, c) !== '')
  )
  const byCell = new Map<string, StandardRow[]>()
  for (const r of rows) {
    const k = levelOf(factors, r)!.join(',')
    const a = byCell.get(k)
    if (a) a.push(r)
    else byCell.set(k, [r])
  }
  const varying = (rs: StandardRow[]): ConditionKey[] =>
    ctx.filter((d) => new Set(rs.map((r) => String(condValue(r, d) ?? ''))).size > 1)
  const vary = new Map([...byCell].map(([k, rs]) => [k, varying(rs)]))
  const widest = Math.max(0, ...[...vary.values()].map((v) => v.length))
  const drivers = [...byCell.keys()].filter((k) => vary.get(k)!.length === widest)
  const dims = drivers.length ? vary.get(drivers[0])! : []
  const fixed = ctx.filter(
    (d) => dims.includes(d) && [...vary.values()].some((v) => !v.includes(d))
  )
  // every distinct context of the driving cells, on the dims they vary on
  const keyOn = (r: StandardRow, on: ConditionKey[]): string =>
    on.map((d) => String(condValue(r, d) ?? '')).join('\u0001')
  const reps = new Map<string, StandardRow>()
  for (const k of drivers)
    for (const r of byCell.get(k)!) {
      const key = keyOn(r, dims)
      if (!reps.has(key)) reps.set(key, r)
    }
  if (!reps.size && rows.length) reps.set('', rows[0])
  const slices = [...reps.values()].map((rep) => {
    const cellRows = new Map<string, StandardRow[]>()
    for (const [k, rs] of byCell) {
      const on = vary.get(k)!.filter((d) => dims.includes(d))
      const want = keyOn(rep, on)
      const sel = rs.filter((r) => keyOn(r, on) === want)
      if (sel.length) cellRows.set(k, sel)
    }
    return { rep, cellRows }
  })
  return { slices, context: ctx, fixed }
}

/** What a run would fit, without the genes: each slice's context and the design cells present
 *  (level index per factor) — the Compare window's preview, on its one row per sample. */
export function anovaLayout(input: AnovaInput): {
  slices: Array<{ context: Array<[ConditionKey, string | number | null]>; cells: number[][] }>
  context: ConditionKey[]
  fixed: ConditionKey[]
} {
  const { slices, context, fixed } = slicesOf(input)
  return {
    slices: slices.map(({ rep, cellRows }) => ({
      context: context.map((d) => [d, condValue(rep, d)] as [ConditionKey, string | number | null]),
      cells: [...cellRows.keys()].map((k) => k.split(',').map(Number))
    })),
    context,
    fixed
  }
}

/** Each term's type II df on a set of design cells (one observation each), as a run gives a gene
 *  measured in every one of them — 0 for a term the cells can't estimate (a nested design), less
 *  than its full df where combinations are missing. */
export function termDf(
  factors: AnovaFactor[],
  terms: AnovaTerm[],
  cells: number[][],
  shared?: SharedBaseline
): number[] {
  const design = buildDesign(factors, terms, shared)
  const X = cells.map((c) => design.rowOf(c))
  const allCols = design.term.map((_, c) => c)
  const contains = (u: AnovaTerm, t: AnovaTerm): boolean =>
    t.factors.every((f) => u.factors.includes(f))
  return terms.map((t, ti) => {
    const without = terms.map((u, ui) => (contains(u, t) ? -1 : ui)).filter((ui) => ui >= 0)
    const colsOf = (ts: number[]): number[] =>
      allCols.filter((c) => design.term[c] === -1 || ts.includes(design.term[c]))
    return (
      basisOf(X, colsOf([...without, ti])).cols.length - basisOf(X, colsOf(without)).cols.length
    )
  })
}
