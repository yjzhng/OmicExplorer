/** contrast: its node contract (see nodes/contract.ts). */
import type { ContrastConfig } from '../../graph/config/contrast'
import { defineSpec } from '../contract'
import { contrastMethods } from './methods'
import { contrastRoles } from './roles'

export const contrastSpec = defineSpec<'contrast'>({
  kind: 'contrast',
  label: 'Contrast',
  methods: contrastMethods,
  roles: contrastRoles,
  subtitle: 'side-by-side A vs B',
  category: 'processing',
  // One Compare (split by a condition), or two same-kind inputs (Compare or Standardize) joined
  // as FC1/FC2 in 'pair' mode.
  input: { accepts: ['comparison', 'curves', 'quantity'], max: Infinity },
  output: 'contrast',
  hasRun: true,
  defaultConfig: (): ContrastConfig => ({
    relationship: 'correlated',
    source: 'select',
    num: {},
    den: {},
    match: []
  })
})
