/** Variance plot's settings by role (graph/config/roles.ts): a view of its ANOVA, so all look. */
import type { VarianceConfig } from '../../graph/config/anovaPlots'
import type { SettingRoles } from '../../graph/config/roles'

export const varianceRoles: SettingRoles<VarianceConfig> = {
  view: 'look',
  topGenes: 'look',
  quick: 'look',
  axes: 'look'
}
