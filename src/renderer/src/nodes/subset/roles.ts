/** Subset's settings by role (graph/config/roles.ts): the conditions, replicates and samples it
 *  keeps decide the table below it, so all are analysis; none is look. */
import type { SubsetConfig } from '../../graph/config/load'
import type { SettingRoles } from '../../graph/config/roles'

export const subsetRoles: SettingRoles<SubsetConfig> = {
  keep: 'analysis',
  reps: 'analysis',
  drop: 'analysis'
}
