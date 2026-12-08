/** Data table's settings by role (graph/config/roles.ts): shows its upstream's table, so all look. */
import type { TableConfig } from '../../graph/config/genePlots'
import type { SettingRoles } from '../../graph/config/roles'

export const tableRoles: SettingRoles<TableConfig> = {
  view: 'look',
  geneMaxLen: 'look',
  idMaxLen: 'look',
  colored: 'look',
  palette: 'look'
}
