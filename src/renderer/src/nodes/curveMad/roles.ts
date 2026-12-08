/** Curve-fit QC's settings by role (graph/config/roles.ts): all look: a QC view of the fit's
 *  own numbers — which check is shown, and whether a flat curve's pEC50 is drawn at 0 there (the
 *  potency and metrics plots, whose pEC50s are results, report it as analysis). */
import type { CurveMadConfig } from '../../graph/config/qc'
import type { SettingRoles } from '../../graph/config/roles'

export const curveMadRoles: SettingRoles<CurveMadConfig> = {
  forcePEC50: 'look',
  yScale: 'look',
  show: 'look',
  check: 'look',
  metricX: 'look',
  metricY: 'look',
  capEnabled: 'look',
  maxPoints: 'look',
  quick: 'look',
  style: 'look',
  axes: 'look'
}
