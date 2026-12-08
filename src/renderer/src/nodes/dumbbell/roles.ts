/** Dumbbell's settings by role (graph/config/roles.ts): a view of its Contrast, so all look. */
import type { DumbbellConfig } from '../../graph/config/genePlots'
import type { SettingRoles } from '../../graph/config/roles'

export const dumbbellRoles: SettingRoles<DumbbellConfig> = {
  topSplit: 'look',
  topUp: 'look',
  topDown: 'look',
  capEnabled: 'look',
  topGenes: 'look',
  order: 'look',
  orient: 'look',
  quick: 'look',
  axes: 'look'
}
