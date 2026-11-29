/**
 * The Contrast window's inter-dataset state (two wired inputs paired as A and B): which inputs are
 * A / B, the match set, and each dataset's per-condition picks — all local until Apply — plus the
 * fixed slices those picks make and whether the pairing is ready to apply.
 */
import { type Dispatch, type SetStateAction, useState } from 'react'

import { type ConditionKey, type PairFix, previewContrastPair } from '../../../engine'
import type { ContrastConfig } from '../../../graph/config/contrast'
import type { Picks, SideKey } from '../../../graph/dialogs/sides'
import { pairSides, toContrastSide } from '../../../graph/models/contrastPair'
import type { PairInput } from '../PairContrastDialog'

export function usePairContrast(
  pair: PairInput[] | undefined,
  initial: {
    match: ConditionKey[]
    pairA?: string
    pairB?: string
    pairFix?: PairFix
    matchSet?: boolean
  }
): {
  pairPick: { a?: string; b?: string }
  setPairPick: Dispatch<SetStateAction<{ a?: string; b?: string }>>
  pairMatch: ConditionKey[]
  setPairMatch: Dispatch<SetStateAction<ConditionKey[]>>
  pairPicks: Record<SideKey, Picks>
  setPairPicks: Dispatch<SetStateAction<Record<SideKey, Picks>>>
  pairFix: PairFix
  pairReady: boolean
} {
  // Inter-dataset picks (which wired inputs are A/B) and match set — local until Apply.
  const [pairPick, setPairPick] = useState<{ a?: string; b?: string }>(() => {
    const ids = (pair ?? []).map((i) => i.id)
    const s = pairSides({ pairA: initial.pairA, pairB: initial.pairB } as ContrastConfig, ids)
    return s ? { a: s[0], b: s[1] } : {}
  })
  // Match set defaults to every shared condition (nothing pooled) until the user has chosen.
  const [pairMatch, setPairMatch] = useState<ConditionKey[]>(() => {
    if (initial.matchSet) return initial.match
    const s = pairSides(
      { pairA: initial.pairA, pairB: initial.pairB } as ContrastConfig,
      (pair ?? []).map((i) => i.id)
    )
    if (!s) return initial.match
    const A = toContrastSide(pair?.find((i) => i.id === s[0])?.result)
    const B = toContrastSide(pair?.find((i) => i.id === s[1])?.result)
    return previewContrastPair(A, B, []).candidates
  })
  // Inter-dataset picks: per dataset, the values each condition is narrowed to (absent = all of
  // that dataset's). A saved single-value pin reads as a one-value pick.
  const [pairPicks, setPairPicks] = useState<Record<SideKey, Picks>>(() => {
    const read = (pins: PairFix['a'] | undefined): Picks => {
      const out: Picks = {}
      for (const [c, v] of Object.entries(pins ?? {}) as [ConditionKey, string | string[]][])
        if (v != null && v !== '') out[c] = Array.isArray(v) ? v.map(String) : [v]
      return out
    }
    return { a: read(initial.pairFix?.a), b: read(initial.pairFix?.b) }
  })
  const pairFix: PairFix = { a: { ...pairPicks.a }, b: { ...pairPicks.b } }
  const pairReady = (() => {
    const A = pair?.find((i) => i.id === pairPick.a)?.result
    const B = pair?.find((i) => i.id === pairPick.b)?.result
    if (!A || !B || !(A.kind === 'compare' || A.kind === 'standardize') || B.kind !== A.kind)
      return false
    // Nothing left to pool (every unmatched condition one slice per dataset), and no side emptied.
    const p = previewContrastPair(
      toContrastSide(A),
      toContrastSide(B),
      pairMatch,
      { a: 'A', b: 'B' },
      pairFix
    )
    const emptied = (['a', 'b'] as const).some((s) =>
      (Object.keys(pairPicks[s]) as ConditionKey[]).some(
        (c) =>
          (p.values[c]?.[s].length ?? 0) > 0 &&
          !(p.values[c]?.[s] ?? []).some((v) => pairPicks[s][c]!.includes(v))
      )
    )
    return p.unpinned.length === 0 && !emptied
  })()
  return {
    pairPick,
    setPairPick,
    pairMatch,
    setPairMatch,
    pairPicks,
    setPairPicks,
    pairFix,
    pairReady
  }
}
