/** Subset's methods rows: the condition values, replicates and samples it keeps (engine
 *  subsetStandardize; off Load data, applied by Clean data as it reads the import). A condition
 *  with no values picked is unfiltered. */
import { condLabel, type ConditionKey } from '../../engine'
import type { SubsetConfig } from '../../graph/config/load'
import { methodRows } from '../../graph/methods/rows'
import type { MethodRow } from '../../graph/methods/types'

export function subsetMethods(config: unknown): MethodRow[] {
  const c = (config ?? {}) as Partial<SubsetConfig>
  const m = methodRows()
  m.in('Subset')
  const kept = Object.entries(c.keep ?? {}).filter(([, v]) => v && v.length)
  if (!kept.length) m.add('conditions', 'all values kept')
  for (const [k, v] of kept) m.add(condLabel(k as ConditionKey), v!.join(', '))
  m.add('replicate', c.reps?.length ? c.reps.join(', ') : 'all')
  m.add('samples left out', c.drop?.length ? c.drop.join(', ') : 'none')
  return m.rows
}
