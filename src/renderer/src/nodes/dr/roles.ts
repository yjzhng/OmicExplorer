/** Dose/time-response's settings by role (graph/config/roles.ts): the condition it's over is the
 *  tile's own (one per numeric condition — kit/variants.ts): structure, always kept with the tile;
 *  the rest is look — which fitted line is drawn (`model`) picks among the fit's own. */
import type { DRConfig } from '../../graph/config/dr'
import type { SettingRoles } from '../../graph/config/roles'

export const drRoles: SettingRoles<DRConfig> = {
  fcPalette: 'look',
  topSplit: 'look',
  topUp: 'look',
  topDown: 'look',
  axis: 'structure',
  model: 'look',
  categorical: 'look',
  capEnabled: 'look',
  topGenes: 'look',
  quick: 'look',
  axes: 'look',
  yScale: 'look',
  view: 'look',
  lineWidth: 'look',
  lineColor: 'look',
  lineOpacity: 'look',
  points: 'look',
  pointSize: 'look',
  pointColor: 'look',
  pointOpacity: 'look',
  errors: 'look',
  errorStyle: 'look',
  errorColor: 'look',
  errorOpacity: 'look',
  ec50Line: 'look'
}
