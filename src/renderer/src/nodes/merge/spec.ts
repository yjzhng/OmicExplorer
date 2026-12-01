/** merge: its node contract (see nodes/contract.ts). */
import type { MergeConfig } from '../../graph/types'
import { defineSpec } from '../contract'

/** A new Merge's condition. (Here, not in inputs.ts: that reads the registry, which reads this.) */
export const DEFAULT_MERGE_CONDITION = 'batch'

export const mergeSpec = defineSpec<'merge'>({
  kind: 'merge',
  label: 'Merge',
  subtitle: 'pool datasets into one',
  category: 'processing',
  // Chaining works without listing 'merge' here: outputKindOf resolves a Merge to the
  // standardize result it emits.
  input: { accepts: ['quantity'], max: Infinity },
  output: 'quantity',
  hasRun: true,
  // a new Merge compiles (its condition DEFAULT_MERGE_CONDITION until named); an older one's
  // config has neither mode nor condition (pools)
  defaultConfig: (): MergeConfig => ({ mode: 'compile' })
})
