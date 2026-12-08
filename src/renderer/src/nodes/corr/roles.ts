/** Correlation plot's settings by role (graph/config/roles.ts): the metric each sample pair is
 *  scored by and whether the samples are clustered decide the numbers shown and their clustering —
 *  analysis, though the run scores every metric and the tile picks one. The unclustered sample
 *  order, the palette and the axes are look. */
import type { CorrConfig } from '../../graph/config/qc'
import type { SettingRoles } from '../../graph/config/roles'

export const corrRoles: SettingRoles<CorrConfig> = {
  metric: 'analysis',
  cluster: 'analysis',
  sampleOrder: 'look',
  quick: 'look',
  palette: 'look',
  axes: 'look'
}
