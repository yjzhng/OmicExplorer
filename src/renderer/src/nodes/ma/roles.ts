/** MA's settings by role (graph/config/roles.ts): a view of its Compare, so all look. Its
 *  fold-change lines are the Compare's threshold (ma/View.tsx), not its own fcLow / fcHigh. */
import type { MAConfig } from '../../graph/config/pointPlots'
import type { SettingRoles } from '../../graph/config/roles'

export const maRoles: SettingRoles<MAConfig> = {
  fcPalette: 'look',
  fcLow: 'look',
  fcHigh: 'look',
  capEnabled: 'look',
  labelTop: 'look',
  style: 'look',
  axes: 'look'
}
