/**
 * The interactive import's edits to the per-sample conditions, as pure functions returning the next
 * conditions (and painted spans): a blank sample row, a token range painted onto the active rows
 * (re-anchored on each row's own layout), a bulk rename of a condition's values, and a custom
 * condition dropped along with every value and span it held.
 */
import type { InteractiveSampleCond } from '../../../engine'
import {
  applyAnchor,
  condOf,
  deriveAnchor,
  type Field,
  type RowSpans,
  spanValue,
  withCond,
  withEdited
} from './fields'

/** A sample's conditions before any are set. */
export const blankCond = (h: string): InteractiveSampleCond => ({
  sample: h,
  include: true,
  cell: '',
  cmpd: '',
  dose: '',
  time: '',
  rep: ''
})

/** Tag `field` from a token range painted on `refName` (any active row). The region is anchored
 *  relative to that row's already-painted neighbours (see deriveAnchor) and re-placed on each
 *  ACTIVE row against ITS OWN layout — so rows with internal underscores on only some names
 *  (cellA vs cell_typeA) are tagged correctly without disturbing an existing paint. Each row keeps
 *  its own span; nothing is applied globally. Re-tagging a field's exact region clears it (`same`).
 *  `hit`: the rows tagged. */
export function paintedConditions({
  field,
  refName,
  tokStart,
  tokEnd,
  activeSamples,
  conditions,
  spans,
  hidden,
  delims
}: {
  field: Field
  refName: string
  tokStart: number
  tokEnd: number
  activeSamples: string[]
  conditions: Record<string, InteractiveSampleCond>
  spans: Record<string, RowSpans>
  /** the conditions switched off */
  hidden: Set<Field>
  delims: string[]
}): {
  conditions: Record<string, InteractiveSampleCond>
  spans: Record<string, RowSpans>
  same: boolean
  hit: number
} {
  // Placed among the conditions that are on: a switched-off one's spans aren't shown, so they
  // neither anchor a paint nor block its tokens. Tags are exclusive, the last on top: a paint
  // over a switched-off one's tokens takes them, and that tag (and its value on the row) goes.
  const shown = (rs: RowSpans | undefined): RowSpans =>
    Object.fromEntries(Object.entries(rs ?? {}).filter(([f]) => !hidden.has(f)))
  const refSpans = shown(spans[refName])
  // Re-painting a field's own current region (on the row it was derived from) clears it.
  const existing = refSpans[field]
  const same = !!existing && existing[0] === tokStart && existing[1] === tokEnd
  const desc = deriveAnchor(refName, tokStart, tokEnd, refSpans, field, delims)
  const nextConditions: Record<string, InteractiveSampleCond> = { ...conditions }
  const nextSpans: Record<string, RowSpans> = { ...spans }
  let hit = 0
  for (const sc of activeSamples) {
    const base = nextConditions[sc] ?? blankCond(sc)
    const rowSpans: RowSpans = { ...(nextSpans[sc] ?? {}) }
    if (same) {
      delete rowSpans[field]
      nextConditions[sc] = withEdited(withCond(base, field, ''), field, false)
    } else {
      const span = applyAnchor(sc, shown(rowSpans), desc, field, delims)
      if (!span) continue
      let next = base
      for (const [f, sp] of Object.entries(rowSpans)) {
        if (f === field || !sp || !hidden.has(f) || sp[1] <= span[0] || sp[0] >= span[1]) continue
        delete rowSpans[f]
        next = withEdited(withCond(next, f, ''), f, false)
      }
      rowSpans[field] = span
      nextConditions[sc] = withEdited(
        withCond(next, field, spanValue(sc, span, delims)),
        field,
        false
      )
      hit++
    }
    nextSpans[sc] = rowSpans
  }
  return { conditions: nextConditions, spans: nextSpans, same, hit }
}

/** Refactor (bulk-rename) condition values across every sample that carries them, in one edit —
 *  `map` is old value → new value: e.g. "drugA" → "Drug A" in the cmpd column, or (the bar's text
 *  mode) every time value with "min" removed. */
export function renamedConditions(
  conditions: Record<string, InteractiveSampleCond>,
  sampleCols: string[],
  field: Field,
  map: Record<string, string>
): Record<string, InteractiveSampleCond> {
  const next: Record<string, InteractiveSampleCond> = { ...conditions }
  for (const sc of sampleCols) {
    const cur = conditions[sc] ?? blankCond(sc)
    // Trimmed, as the rename bar lists values — so "(blank)" also takes whitespace-only cells.
    const old = condOf(cur, field).trim()
    if (Object.prototype.hasOwnProperty.call(map, old) && map[old] !== old)
      next[sc] = withEdited(withCond(cur, field, map[old]), field, true)
  }
  return next
}

/** A custom condition dropped from every sample's values and from the painted spans (which are
 *  keyed by field name and would otherwise linger and re-highlight a stale region). */
export function withoutCustom(
  conditions: Record<string, InteractiveSampleCond>,
  spans: Record<string, RowSpans>,
  name: string
): { conditions: Record<string, InteractiveSampleCond>; spans: Record<string, RowSpans> } {
  const nextConditions: Record<string, InteractiveSampleCond> = {}
  for (const [sc, c] of Object.entries(conditions)) {
    if (c.extra?.[name] == null) {
      nextConditions[sc] = c
      continue
    }
    const extra = { ...c.extra }
    delete extra[name]
    nextConditions[sc] = { ...c, extra }
  }
  const nextSpans: Record<string, RowSpans> = {}
  for (const [sc, rs] of Object.entries(spans)) {
    const next = { ...rs }
    delete next[name]
    nextSpans[sc] = next
  }
  return { conditions: nextConditions, spans: nextSpans }
}
