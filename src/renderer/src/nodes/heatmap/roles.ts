/** Heatmap's settings by role (graph/config/roles.ts): a fold-change heatmap's run clusters under
 *  its gene cap (top-N by |log₂FC|, and how it splits up / down), linkage, leaf order and condition
 *  distance (runKey.ts; a change to one runs it again) — analysis. The rows shown, palettes,
 *  condition bar, sample order, the tree's cut into drawn modules and the trees are look. */
import type { HeatmapConfig } from '../../graph/config/heatmap'
import type { SettingRoles } from '../../graph/config/roles'

export const heatmapRoles: SettingRoles<HeatmapConfig> = {
  fcPalette: 'look',
  topSplit: 'analysis',
  topUp: 'analysis',
  topDown: 'analysis',
  fcRows: 'look',
  valuePalette: 'look',
  capEnabled: 'analysis',
  maxGenes: 'analysis',
  // unused (an intensity heatmap follows Clean data's log setting): changes nothing
  log10: 'look',
  orient: 'look',
  condBar: 'look',
  sampleOrder: 'look',
  linkage: 'analysis',
  leafOrder: 'analysis',
  condDistance: 'analysis',
  dendroClades: 'look',
  geneModules: 'look',
  geneTree: 'look',
  geneCategorical: 'look',
  dendroColClades: 'look',
  condModules: 'look',
  condTree: 'look',
  condCategorical: 'look',
  quick: 'look',
  axes: 'look'
}
