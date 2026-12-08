/** A Contrast's methods rows: its two sides (two groups of one dataset, or two datasets) and how
 *  divergent genes are called — a prediction band about a line (correlated) or a cutoff on each
 *  axis (independent) — each default spelled out (engine compare/contrast.ts, contrastCalls.ts). */
import {
  AXIS_TAILS,
  type AxisTail,
  condLabel,
  type ConditionKey,
  type CondSelector,
  type ContrastFeatureId,
  statTails,
  upperOnly
} from '../../engine'
import { type ContrastConfig, resolveContrastSource } from '../../graph/config/contrast'
import { conds, fmt, fromLog10, methodRows } from '../../graph/methods/rows'
import type { MethodRow, MethodsInput } from '../../graph/methods/types'
import { pairSides, selectSource } from '../../graph/models/contrastPair'
import { sideTailPct } from '../../graph/models/contrastModel'

type Rows = ReturnType<typeof methodRows>

/** A side's pinned values ("cmpd: drugA; dose: 10"), a bare-string pin read as one value. */
const side = (s: Partial<Record<ConditionKey, string | string[]>> | undefined): string => {
  const parts = Object.entries(s ?? {})
    .map(([c, v]) => [c, typeof v === 'string' ? [v] : (v ?? [])] as const)
    .filter(([, v]) => v.length)
    .map(([c, v]) => `${condLabel(c as ConditionKey)}: ${v.join(', ')}`)
  return parts.length ? parts.join('; ') : '—'
}

/** A band level as a methods section states it: "99% (two-sided; 0.5% per side)". */
const band = (conf: number): string =>
  `${fmt(conf * 100)}% (two-sided; ${sideTailPct(conf)}% per side)`

const FEATURE: Record<ContrastFeatureId, string> = {
  value: 'value',
  sd: 'SD',
  cv: 'CV',
  p: 'significance',
  pec50: 'potency'
}
const TAIL: Record<AxisTail, string> = {
  aUp: 'A (y-axis) top',
  aDown: 'A (y-axis) bottom',
  bUp: 'B (x-axis) top',
  bDown: 'B (x-axis) bottom'
}

/** Which wired inputs it compares, by name: the two datasets, or — of several wired — the one its
 *  groups are taken from (pairA / pairB / selectFrom are tile ids; as the run resolves them). */
function wiredSides(m: Rows, c: ContrastConfig, inputs: MethodsInput[] | undefined): void {
  if (!inputs?.length) return
  const ids = inputs.map((i) => i.id)
  const nameOf = (id: string | undefined): string => inputs.find((i) => i.id === id)?.name ?? '—'
  if (resolveContrastSource(c, ids.length) === 'pair') {
    const s = pairSides(c, ids)
    if (!s) return
    m.add('dataset A (y-axis)', nameOf(s[0]))
    m.add('dataset B (x-axis)', nameOf(s[1]))
  } else if (ids.length > 1) m.add('groups taken from', nameOf(selectSource(c, ids)))
}

function sides(m: Rows, c: ContrastConfig, inputs: MethodsInput[] | undefined): void {
  m.in('Contrast')
  // the wiring decides when unset: one input, two groups of it; two or more, two of them
  // (resolveContrastSource)
  const source = c.source
  m.add(
    'source',
    source === 'pair'
      ? 'two datasets'
      : source === 'select'
        ? 'two groups within one dataset'
        : 'two groups within one dataset (two datasets when two or more are wired)'
  )
  wiredSides(m, c, inputs)
  if (source !== 'pair') {
    m.add('group A', side(c.num as CondSelector | undefined))
    m.add('group B', side(c.den as CondSelector | undefined))
  }
  if (source !== 'select' && c.pairFix) {
    m.add('dataset A fixed to', side(c.pairFix.a))
    m.add('dataset B fixed to', side(c.pairFix.b))
  }
  // run: cfg.match ?? [] — none joins on the gene alone
  m.add('matched like-for-like', c.match?.length ? conds(c.match) : 'none (one point per gene)')
}

function statistic(m: Rows, c: ContrastConfig): void {
  m.in('Statistic')
  const stat = c.stat ?? {}
  // the engine bands every relationship but 'independent' (contrastCalls.ts reclassify)
  if (c.relationship !== 'independent') {
    m.add('relationship', 'correlated')
    m.add(
      'model',
      stat.model === 'identity' ? 'identity (y = x)' : 'linear correlation (fitted OLS line)'
    )
    const { confUp, confDown } = statTails(stat)
    if (stat.asymmetric) {
      m.add('prediction band (top)', band(confUp))
      m.add('prediction band (bottom)', band(confDown))
    } else m.add('prediction band', band(confUp))
  } else {
    m.add('relationship', 'independent')
    m.add('model', 'linear cutoff (each axis on its own)')
    // each tail as set; a tail not set takes its axis's own Compare's (valueCutoffs)
    for (const [f, own] of Object.entries(stat.values ?? {}) as [
      ContrastFeatureId,
      Partial<Record<AxisTail, number | null>> | undefined
    ][]) {
      for (const t of AXIS_TAILS) {
        if (own?.[t] === undefined) continue
        if (upperOnly(f) && (t === 'aDown' || t === 'bDown')) continue
        const v = own[t]
        m.add(
          `${FEATURE[f] ?? f}: ${TAIL[t]}`,
          v == null ? 'none' : upperOnly(f) ? `p (or q) ≤ ${fmt(fromLog10(v))}` : v
        )
      }
    }
    m.add(
      'cutoffs not set',
      'each axis its own Compare’s (log₂FC limits, significance floor); none otherwise'
    )
  }
  m.add('divergent genes', 'kept only where a side is itself significant (Compare inputs)')
}

export function contrastMethods(config: unknown, inputs?: MethodsInput[]): MethodRow[] {
  const c = (config ?? {}) as ContrastConfig
  const m = methodRows()
  sides(m, c, inputs)
  statistic(m, c)
  return m.rows
}
