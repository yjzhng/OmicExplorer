/** Scatter's settings by role (graph/config/roles.ts): a view of its input, so all look. */
import type { ScatterConfig } from '../../graph/config/pointPlots'
import type { SettingRoles } from '../../graph/config/roles'

export const scatterRoles: SettingRoles<ScatterConfig> = {
  fcPalette: 'look',
  capEnabled: 'look',
  labelTop: 'look',
  style: 'look',
  axes: 'look'
}
