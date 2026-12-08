/** Merge's settings by role (graph/config/roles.ts): how its inputs are joined and the condition
 *  (and its values) that tells them apart become part of the merged table, so all are analysis;
 *  none is look. */
import type { SettingRoles } from '../../graph/config/roles'
import type { MergeConfig } from '../../graph/types'

export const mergeRoles: SettingRoles<MergeConfig> = {
  mode: 'analysis',
  condition: 'analysis',
  values: 'analysis'
}
