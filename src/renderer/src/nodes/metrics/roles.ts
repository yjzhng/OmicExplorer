/** Curve metrics plot's settings by role (graph/config/roles.ts): a flat curve's potency and a 2-D
 *  fit's values as they are or as a change from the reference slice change the values drawn —
 *  analysis; so is the metric, which decides whether the flat-curve rule applies. */
import type { MetricsConfig } from '../../graph/config/dr'
import type { SettingRoles } from '../../graph/config/roles'

export const metricsRoles: SettingRoles<MetricsConfig> = {
  forcePEC50: 'analysis',
  metric: 'analysis',
  show: 'analysis',
  quick: 'look'
}
