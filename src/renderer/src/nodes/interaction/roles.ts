/** Interaction plot's settings by role (graph/config/roles.ts): a view of its ANOVA's fitted
 *  means, so all look — the factors picked choose which means are shown. */
import type { InteractionConfig } from '../../graph/config/anovaPlots'
import type { SettingRoles } from '../../graph/config/roles'

export const interactionRoles: SettingRoles<InteractionConfig> = {
  lineWidth: 'look',
  lineColor: 'look',
  lineOpacity: 'look',
  points: 'look',
  pointSize: 'look',
  pointColor: 'look',
  pointOpacity: 'look',
  errors: 'look',
  errorStyle: 'look',
  errorColor: 'look',
  errorOpacity: 'look',
  xFactor: 'look',
  lineFactor: 'look',
  dim: 'look',
  show: 'look',
  quick: 'look',
  axes: 'look'
}
