/** Building a step's methods rows (graph/methods): one section at a time, each setting's value
 *  spelled the way a methods section states it. */
import { condLabel, type ConditionKey } from '../../engine'
import type { MethodRow } from './types'

type Value = string | number | boolean | null | undefined

/** A value as text: on/off for a switch, a number as written (no float noise), '—' for none. */
export function fmt(v: Value): string {
  if (v == null || v === '') return '—'
  if (typeof v === 'boolean') return v ? 'on' : 'off'
  if (typeof v === 'number') return Number.isFinite(v) ? String(Number(v.toPrecision(6))) : '—'
  return v
}

/** Conditions by name, joined; '—' for none. */
export const conds = (cs: readonly ConditionKey[] | null | undefined): string =>
  cs?.length ? cs.map(condLabel).join(', ') : '—'

/** −log₁₀ p back to p (a cutoff stored as its −log₁₀). */
export const fromLog10 = (x: number): number => Math.pow(10, -x)

/** Rows of one step, section by section: `in(section)` then `add(parameter, value)`. */
export function methodRows(): {
  in: (section: string) => void
  add: (parameter: string, value: Value) => void
  rows: MethodRow[]
} {
  const rows: MethodRow[] = []
  let section = ''
  return {
    in: (s) => void (section = s),
    add: (parameter, value) => void rows.push({ section, parameter, value: fmt(value) }),
    rows
  }
}
