/** Compare's and Curve fit's settings by role (graph/config/roles.ts) — one list, as they share
 *  CompareConfig. Only the effect classes' display names are look: they relabel legends and tables
 *  and never stale the result (graph/state/config.ts setCompareEffectLabels). The model view is
 *  analysis though no re-run follows it: it picks which model's fold changes every step below
 *  reads — a heatmap's clustering and enrichment run again on them, undescribed genes go NA
 *  (graph/results/modelView.ts). The method preset name is analysis too: it's what the methods
 *  name the curve method by. Legacy fields count as the analysis they were. */
import type { CompareConfig } from '../../graph/config/compare'
import type { SettingRoles } from '../../graph/config/roles'

export const compareRoles: SettingRoles<CompareConfig> = {
  analysis: 'analysis',
  method: 'analysis',
  splitBatch: 'analysis',
  curveAxis: 'analysis',
  axisScale: 'analysis',
  asFactor: 'analysis',
  axisBaseline: 'analysis',
  axisFits: 'analysis',
  surfacePair: 'analysis',
  detection: 'analysis',
  curveMethod: 'analysis',
  modelView: 'analysis',
  interpolation: 'analysis',
  surface: 'analysis',
  surfaceDescription: 'analysis',
  surfaceIntent: 'analysis',
  responseAxis: 'analysis',
  changesStat: 'analysis',
  describeAll: 'analysis',
  controlBackground: 'analysis',
  doseUnit: 'analysis',
  transform: 'analysis',
  num: 'analysis',
  den: 'analysis',
  match: 'analysis',
  compared: 'analysis',
  pool: 'analysis',
  condition: 'analysis',
  pairNum: 'analysis',
  pairDen: 'analysis',
  condition2: 'analysis',
  pair2Num: 'analysis',
  pair2Den: 'analysis',
  threshold: 'analysis',
  effectLabels: 'look'
}
