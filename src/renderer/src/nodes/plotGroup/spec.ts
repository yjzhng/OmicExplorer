/** plotGroup: its node contract (see nodes/contract.ts). */
import type { PlotGroupConfig } from '../../graph/types'
import { defineSpec } from '../contract'
import { plotGroupRoles } from './roles'

export const plotGroupSpec = defineSpec<'plotGroup'>({
  kind: 'plotGroup',
  label: 'Plot',
  roles: plotGroupRoles,
  category: 'plotting',
  // Union of every plotting op's inputs, so a group can wire from any of them; all its
  // children must be compatible with the single upstream it actually binds to.
  input: { accepts: ['quantity', 'comparison', 'curves', 'contrast'] },
  output: null,
  hasRun: true,
  defaultConfig: (): PlotGroupConfig => ({ children: [] })
})
