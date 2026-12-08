/** Bar plot's settings by role (graph/config/roles.ts): what the error bars stand for (SD, SEM,
 *  95% CI) is a computed number — analysis. The axis condition, order, scale, replicate dots and
 *  colours are look. */
import type { BarConfig } from '../../graph/config/genePlots'
import type { SettingRoles } from '../../graph/config/roles'

export const geneBarRoles: SettingRoles<BarConfig> = {
  categorical: 'look',
  orient: 'look',
  yScale: 'look',
  sampleOrder: 'look',
  axis: 'look',
  quick: 'look',
  replicates: 'look',
  repSize: 'look',
  repOpacity: 'look',
  repColor: 'look',
  repJitter: 'look',
  error: 'analysis',
  errorWidth: 'look',
  errorColor: 'look',
  colorBy: 'look',
  colorConds: 'look',
  colorPicks: 'look',
  fadeCond: 'look',
  axes: 'look'
}
