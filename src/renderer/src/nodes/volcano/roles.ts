/** Volcano's settings by role (graph/config/roles.ts): a view of its Compare, so all look —
 *  the significance axis follows the Compare's threshold, and drawing untested genes at 0 or
 *  hiding them changes no result. */
import type { VolcanoConfig } from '../../graph/config/pointPlots'
import type { SettingRoles } from '../../graph/config/roles'

export const volcanoRoles: SettingRoles<VolcanoConfig> = {
  fcPalette: 'look',
  capEnabled: 'look',
  labelTop: 'look',
  untestedAtZero: 'look',
  style: 'look',
  axes: 'look'
}
