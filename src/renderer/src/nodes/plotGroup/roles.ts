/** A plot group's settings by role (graph/config/roles.ts). Its plots are its structure; their
 *  settings are each their own kind's (a template keeps them by those kinds' roles — template.ts).
 *  Whether the stack is folded on the canvas is look. */
import type { SettingRoles } from '../../graph/config/roles'
import type { PlotGroupConfig } from '../../graph/types'

export const plotGroupRoles: SettingRoles<PlotGroupConfig> = {
  children: 'structure',
  collapsed: 'look'
}
