/** Clean data's settings by role (graph/config/roles.ts): everything it does to the table is
 *  analysis; only how log values are displayed is look. */
import type { StandardizeConfig } from '../../graph/config/standardize'
import type { SettingRoles } from '../../graph/config/roles'

export const standardizeRoles: SettingRoles<StandardizeConfig> = {
  activeConditions: 'analysis',
  cleanupEnabled: 'analysis',
  minSamplePct: 'analysis',
  minSampleUnit: 'analysis',
  minSampleCount: 'analysis',
  minSamplePctBy: 'analysis',
  cleanupMode: 'analysis',
  logTransform: 'analysis',
  logDisplay: 'look',
  normalizeEnabled: 'analysis',
  normalizeReference: 'analysis',
  normalizeProteins: 'analysis',
  normalizeProtein: 'analysis',
  normalizeCombine: 'analysis',
  normalizeMissing: 'analysis',
  normalizeSpread: 'analysis',
  batchEnabled: 'analysis',
  batchBy: 'analysis',
  batches: 'analysis',
  batchFrom: 'analysis',
  batchEdited: 'analysis',
  imputeEnabled: 'analysis',
  imputeMethod: 'analysis',
  imputeShift: 'analysis',
  imputeWidth: 'analysis'
}
