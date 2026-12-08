/** compare: its node contract (see nodes/contract.ts). */
import type { CompareConfig } from '../../graph/config/compare'
import { DEFAULT_THRESHOLD } from '../../engine'
import { defineSpec } from '../contract'
import { compareMethods } from './methods'
import { compareRoles } from './roles'

export const compareSpec = defineSpec<'compare'>({
  kind: 'compare',
  label: 'Compare',
  methods: compareMethods,
  roles: compareRoles,
  subtitle: 'fold change of A | B',
  category: 'processing',
  input: { accepts: ['quantity'], max: 2 },
  output: 'comparison',
  hasRun: true,
  defaultConfig: (): CompareConfig => ({
    analysis: 'compare',
    method: 'ttest',
    // Fresh tile: nothing declared — the user opens "Configure comparison" to define it.
    num: {},
    den: {},
    match: [],
    condition: 'cmpd',
    pairNum: '',
    pairDen: '',
    condition2: 'dose',
    pair2Num: '',
    pair2Den: '',
    // The P-value route, on the hyperbolic boundary (as switching back to P-value picks).
    threshold: { ...DEFAULT_THRESHOLD, type: 'non-linear', statType: 'pP' }
  })
})
