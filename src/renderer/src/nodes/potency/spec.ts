/** potency: its node contract (see nodes/contract.ts). */
import type { PotencyConfig } from '../../graph/config/dr'
import { defineSpec } from '../contract'
import { potencyMethods } from './methods'
import { potencyRoles } from './roles'

export const potencySpec = defineSpec<'potency'>({
  kind: 'potency',
  label: 'Potency',
  methods: potencyMethods,
  roles: potencyRoles,
  category: 'plotting',
  // A curve fit's pEC50 against its curve fold change (CurveCurator's potency plot).
  input: { accepts: ['curves'] },
  output: null,
  hasRun: true,
  defaultConfig: (): PotencyConfig => ({ show: 'all', capEnabled: false, labelTop: 20 }),
  plot: {
    tileHint: 'Curve potency (pEC50) vs fold change. Select to view.',
    configurable: true,
    legend: 'groups',
    axes: true,
    guides: true
  }
})
