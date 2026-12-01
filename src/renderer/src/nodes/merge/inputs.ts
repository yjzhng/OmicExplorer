/** A Merge's inputs and the condition that tells them apart — shared by its run and its settings,
 *  so what the settings show is what the run writes. */
import {
  customCondsIn,
  customSlug,
  RESERVED_COND_NAMES,
  sampleIndex,
  type StandardizeResult
} from '../../engine'
import type { GraphNode, MergeConfig, NodeResult } from '../../graph/types'
import { isStep } from '../../graph/types'
import { stepTitle } from '../../graph/registry'

/** How a Merge joins its inputs (an older one, with neither set, pools). */
export const mergeModeOf = (cfg: MergeConfig): 'compile' | 'pool' =>
  cfg.mode ?? (cfg.condition !== undefined ? 'compile' : 'pool')

export interface MergeInput {
  id: string
  /** its tile's name */
  title: string
  /** its value's default: what tells its tile's name apart from the others' (defaultValues) */
  fallback: string
  /** its value of the condition: the config's, else the default */
  value: string
  std?: StandardizeResult
}

/** Separators between the words of a tile's name. */
const SEP = /[\s_\-.·/|,;:]+/

/** Each name's words, as [start, end) spans of it. */
function words(name: string): Array<[number, number]> {
  const out: Array<[number, number]> = []
  const re = new RegExp(SEP.source, 'g')
  let at = 0
  for (const m of name.matchAll(re)) {
    if (m.index! > at) out.push([at, m.index!])
    at = m.index! + m[0].length
  }
  if (at < name.length) out.push([at, name.length])
  return out
}

/** The inputs' default values: what differs between their names — the words left once those every
 *  name starts and ends with are dropped ("Clean data 4171", "Clean data 4345" → "4171", "4345").
 *  Where that leaves a name with nothing, or two alike, each is its whole name numbered:
 *  "Clean data (1)", "Clean data (2)". */
export function defaultValues(names: readonly string[]): string[] {
  if (names.length < 2) return [...names]
  const ws = names.map(words)
  const text = (i: number, k: number): string => names[i].slice(ws[i][k][0], ws[i][k][1])
  const min = Math.min(...ws.map((w) => w.length))
  let head = 0
  while (head < min && names.every((_, i) => text(i, head) === text(0, head))) head++
  let tail = 0
  while (
    tail < min - head &&
    names.every((_, i) => text(i, ws[i].length - 1 - tail) === text(0, ws[0].length - 1 - tail))
  )
    tail++
  const diff = names.map((n, i) => {
    const w = ws[i]
    const from = head
    const to = w.length - 1 - tail
    return to < from ? '' : n.slice(w[from][0], w[to][1])
  })
  if (diff.every((d) => d) && new Set(diff).size === diff.length) return diff
  if (new Set(names).size === names.length) return [...names]
  return names.map((n, i) => `${n} (${i + 1})`)
}

/** The inputs, in wiring order, with their values. */
export function mergeInputs(
  cfg: MergeConfig,
  upstreamIds: readonly string[],
  nodes: readonly GraphNode[],
  results: Readonly<Record<string, NodeResult | undefined>>
): MergeInput[] {
  const titles = upstreamIds.map((u) => {
    const n = nodes.find((m) => m.id === u)
    return n && isStep(n) ? stepTitle(n) : u
  })
  const fallbacks = defaultValues(titles)
  return upstreamIds.map((id, i) => {
    const r = results[id]
    return {
      id,
      title: titles[i],
      fallback: fallbacks[i],
      value: cfg.values?.[id]?.trim() || fallbacks[i],
      ...(r?.kind === 'standardize' ? { std: r.std } : null)
    }
  })
}

/** Why `name` can't be the Merge's condition, or null: a lowercase identifier (as an import's
 *  custom conditions), not reserved, and not a condition an input already has. */
export function mergeConditionError(name: string, inputs: readonly MergeInput[]): string | null {
  if (!name) return 'Name the condition that tells the datasets apart.'
  if (RESERVED_COND_NAMES.includes(name)) return `“${name}” is reserved — pick another name.`
  if (!/^[a-z][a-z0-9_]*$/.test(name))
    return 'Use lowercase letters, digits and _ (starting with a letter).'
  for (const x of inputs)
    if (
      x.std &&
      customCondsIn(x.std.samples ?? sampleIndex(x.std).reps).some((c) => customSlug(c) === name)
    )
      return `The data already has a condition “${name}” — pick another name.`
  return null
}
