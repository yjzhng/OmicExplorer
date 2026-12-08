/** The Compare's Dose & Time response settings by role (graph/config/roles.ts): the pair it's
 *  over is the tile's own (one per pair — kit/variants.ts): structure, always kept with the tile; the
 *  rest is look. */
import type { TdrConfig } from '../../graph/config/response'
import type { SettingRoles } from '../../graph/config/roles'

export const tdrRoles: SettingRoles<TdrConfig> = {
  fcPalette: 'look',
  pair: 'structure',
  yScale: 'look',
  dim: 'look',
  show: 'look',
  slice: 'look',
  projection: 'look',
  linePalette: 'look',
  linePaletteReverse: 'look',
  lineWidth: 'look',
  lineColor: 'look',
  lineOpacity: 'look',
  points: 'look',
  pointSize: 'look',
  pointSize3d: 'look',
  pointColor: 'look',
  pointOpacity: 'look',
  surfaceOpacity: 'look',
  curves: 'look',
  curveWidth: 'look',
  curveColor: 'look',
  curveOpacity: 'look',
  colorScale: 'look',
  quick: 'look',
  errors: 'look',
  errorStyle: 'look',
  errorColor: 'look',
  errorOpacity: 'look',
  axes: 'look'
}
