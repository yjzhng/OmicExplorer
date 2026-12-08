/** Clean data QC plot's settings by role (graph/config/roles.ts): which QC panel is shown and
 *  how, so all look. */
import type { QcConfig } from '../../graph/config/qc'
import type { SettingRoles } from '../../graph/config/roles'

export const qcRoles: SettingRoles<QcConfig> = {
  categorical: 'look',
  metric: 'look',
  plot: 'look',
  yScale: 'look',
  sampleOrder: 'look',
  colorBy: 'look',
  color: 'look',
  colorConds: 'look',
  colorPicks: 'look',
  fadeCond: 'look',
  quick: 'look',
  axes: 'look'
}
