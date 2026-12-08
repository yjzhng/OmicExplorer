/** Merge's methods rows: how its inputs are joined — compiled under a named condition (each
 *  dataset's samples take its value) or pooled as replicates — and how genes and replicates line
 *  up across them (engine combine.ts). */
import { methodRows } from '../../graph/methods/rows'
import type { MethodRow } from '../../graph/methods/types'
import type { MergeConfig } from '../../graph/types'

/** How it joins its inputs, as the run reads it (inputs.ts mergeModeOf — not imported: inputs.ts
 *  reads the registry, which reads the spec that imports this): unset, by `condition` if named,
 *  else (an older Merge) pooled. */
const modeOf = (c: MergeConfig): 'compile' | 'pool' =>
  c.mode ?? (c.condition !== undefined ? 'compile' : 'pool')

/** A compiling Merge's condition until it's named. */
export const DEFAULT_MERGE_CONDITION = 'batch'

export function mergeMethods(config: unknown): MethodRow[] {
  const c = (config ?? {}) as MergeConfig
  const m = methodRows()
  m.in('Datasets')
  if (modeOf(c) === 'compile') {
    m.add('merge mode', 'compile (each dataset recorded under a condition)')
    m.add('condition name', (c.condition ?? DEFAULT_MERGE_CONDITION).trim() || '—')
    // a dataset's value is set by hand, else what tells its tile's name apart (inputs.ts)
    const set = Object.values(c.values ?? {})
      .map((v) => v.trim())
      .filter(Boolean)
    m.add(
      'dataset values',
      set.length
        ? `${set.join(', ')} (set by hand; any other from its tile's name)`
        : 'from the datasets’ tile names'
    )
  } else {
    m.add('merge mode', 'pool (samples pooled as replicates of matched conditions)')
  }
  m.add('genes matched by', 'ID (uniqID)')
  m.add('replicates', 'renumbered where datasets share a condition')
  return m.rows
}
