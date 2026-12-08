/** Contrast's settings by role (graph/config/roles.ts): its two sides — the groups or the datasets
 *  paired, what they're matched or fixed on — and the statistic calling divergent genes all decide
 *  the result, so all are analysis; none is look. */
import type { ContrastConfig } from '../../graph/config/contrast'
import type { SettingRoles } from '../../graph/config/roles'

export const contrastRoles: SettingRoles<ContrastConfig> = {
  relationship: 'analysis',
  stat: 'analysis',
  source: 'analysis',
  num: 'analysis',
  den: 'analysis',
  match: 'analysis',
  pairA: 'analysis',
  pairB: 'analysis',
  selectFrom: 'analysis',
  pairFix: 'analysis'
}
