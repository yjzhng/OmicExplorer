/**
 * A condition-split Contrast's run (runContrast): one primary comparison table's rows pooled and
 * deduped, split into the two picked levels of one condition, joined side by side per gene and
 * context (FC1 / FC2 / FCdiff), then called for divergence (contrastCalls.ts). Also the small row
 * helpers the paired run shares: reading a condition value, copying the context's custom values,
 * a null-safe difference.
 */
import {
  type CompareResultRow,
  type ConditionKey,
  condsIn,
  type CustomConditionKey,
  customSlug,
  isCustomCond
} from '../types'
import {
  type ContrastInput,
  type ContrastResult,
  type ContrastResultRow,
  valueCutoffs
} from './contrast'
import { addGaussianOutliers } from './contrastCalls'

const cval = (r: CompareResultRow, c: ConditionKey): string | number | null =>
  isCustomCond(c)
    ? (r.extra?.[customSlug(c)] ?? '')
    : ((r as unknown as Record<string, string | number | null>)[c] ?? null)

/** Copy the custom condition values `ctx` names off a source row onto a result row. Only the
 *  context conditions are kept, matching how the preset columns are gated below. */
export const ctxExtra = (
  r: { extra?: Record<string, string> },
  ctx: ConditionKey[]
): { extra?: Record<string, string> } => {
  const keys = ctx.filter(isCustomCond) as CustomConditionKey[]
  if (keys.length === 0) return {}
  const extra: Record<string, string> = {}
  for (const k of keys) extra[customSlug(k)] = r.extra?.[customSlug(k)] ?? ''
  return { extra }
}

export const sub = (a: number | null, b: number | null): number | null =>
  a != null && b != null ? a - b : null

/** Distinct comparison label of a slice, or null if ambiguous/empty. Value rows carry no
 *  label at all, so blanks are ignored rather than collapsing to a "" label. */
function uniqueComparison(rows: CompareResultRow[]): string | null {
  const labels = new Set(rows.map((r) => r.comparison).filter((l) => l != null && l !== ''))
  return labels.size === 1 ? [...labels][0] : null
}

const numeratorOf = (label: string): string => label.split(' | ')[0].trim()

/** Numeric-aware level match (dose 10 vs "10"), mirroring omicViz `_match_series`. */
function matchLevel(v: string | number | null, want: string): boolean {
  if (v == null || v === '') return false
  const a = Number(v)
  const b = Number(want)
  if (Number.isFinite(a) && Number.isFinite(b)) return Math.abs(a - b) < 1e-9
  return String(v) === String(want)
}

export function runContrast(input: ContrastInput): ContrastResult {
  const { condition, pair } = input
  const method = input.relationship === 'independent' ? 'cutoff' : 'ols'
  if (!input.rows.length) return { rows: [], comparisons: [] }
  const [numVal, denVal] = pair

  // Pool + dedupe on the full condition key first: overlapping primary runs would
  // otherwise fan out into cartesian-product rows on the join (omicViz drop_duplicates).
  const seen = new Set<string>()
  const pooled: CompareResultRow[] = []
  // Custom conditions belong in the dedupe key too — two rows differing only in one are distinct
  // measurements, and dropping one as a duplicate would silently discard a whole context.
  const allConds = condsIn(input.rows)
  for (const r of input.rows) {
    const k = [r.uniqID, ...allConds.map((c) => String(cval(r, c)))].join('¦')
    if (seen.has(k)) continue
    seen.add(k)
    pooled.push(r)
  }

  const present = (rows: CompareResultRow[], c: ConditionKey): boolean =>
    rows.some((r) => cval(r, c) !== null && cval(r, c) !== '')

  // Slice the pooled primaries by the two levels of the contrasted condition.
  const sideA = pooled.filter((r) => matchLevel(cval(r, condition), numVal))
  const sideB = pooled.filter((r) => matchLevel(cval(r, condition), denVal))
  if (!sideA.length || !sideB.length) return { rows: [], comparisons: [] }

  // Context the result carries: every OTHER condition present in both slices — the
  // contrasted condition is the axis, exactly as omicViz drops `spec.condition`.
  const ctxConds = condsIn(input.rows).filter(
    (c) => c !== condition && present(sideA, c) && present(sideB, c)
  )
  // Join on the context the two sides actually share. A condition whose levels don't
  // overlap at all — a vehicle recorded only at dose 0 while the drug sits at 2.5/5/10 —
  // can never pair, so joining on it would match nothing. Drop it from the key (its value
  // is still carried through as context from side A), mirroring how veh_norm matches its
  // vehicle on the context *minus* dose.
  const joinConds = ctxConds.filter((c) => {
    const levels = new Set(sideA.map((r) => String(cval(r, c))))
    return sideB.some((r) => levels.has(String(cval(r, c))))
  })

  // Slice labels: for a cmpd contrast the primary `comparison` ("X | DMSO") is the
  // canonical label. For cell/dose/time both sides usually share a compound, so that
  // label would read "X | X" — use the condition value itself (mirrors omicViz).
  const cmp1 = condition === 'cmpd' ? (uniqueComparison(sideA) ?? String(numVal)) : String(numVal)
  const cmp2 = condition === 'cmpd' ? (uniqueComparison(sideB) ?? String(denVal)) : String(denVal)
  const comparison = `${numeratorOf(cmp1)} | ${numeratorOf(cmp2)}`
  const cmpCond: string = condition

  const keyStr = (r: CompareResultRow): string =>
    [r.uniqID, ...joinConds.map((c) => String(cval(r, c)))].join('¦')
  const bIdx = new Map<string, CompareResultRow>()
  for (const b of sideB) if (!bIdx.has(keyStr(b))) bIdx.set(keyStr(b), b)

  const records: ContrastResultRow[] = []
  for (const a of sideA) {
    const b = bIdx.get(keyStr(a))
    if (!b) continue
    records.push({
      uniqID: a.uniqID,
      cell: ctxConds.includes('cell') ? (cval(a, 'cell') as string) : undefined,
      cmpd: ctxConds.includes('cmpd') ? (cval(a, 'cmpd') as string) : undefined,
      dose: ctxConds.includes('dose') ? (cval(a, 'dose') as number | null) : null,
      time: ctxConds.includes('time') ? (cval(a, 'time') as number | null) : null,
      ...ctxExtra(a, ctxConds),
      cmp_cond: cmpCond,
      cmp1,
      cmp2,
      comparison,
      FC1: a.log2FC,
      FC2: b.log2FC,
      FC1err: a.fcSE ?? null,
      FC2err: b.fcSE ?? null,
      FCdiff: sub(a.log2FC, b.log2FC),
      P1: a.pP,
      P2: b.pP,
      Pdiff: sub(a.pP, b.pP),
      Q1: a.pQ,
      Q2: b.pQ,
      Qdiff: sub(a.pQ, b.pQ),
      signf1: a.signf,
      signf2: b.signf,
      effect1: a.effect,
      effect2: b.effect,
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
