/** Potency plot's settings by role (graph/config/roles.ts): where a flat curve's potency goes
 *  changes the values placed — analysis. Which curves are shown, the labels and the look are
 *  look. */
import type { PotencyConfig } from '../../graph/config/dr'
import type { SettingRoles } from '../../graph/config/roles'

export const potencyRoles: SettingRoles<PotencyConfig> = {
  fcPalette: 'look',
  forcePEC50: 'analysis',
  show: 'look',
  quick: 'look',
  capEnabled: 'look',
  labelTop: 'look',
  style: 'look',
  axes: 'look',
  orient: 'look'
}
