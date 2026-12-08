/** Venn & UpSet plot's settings by role (graph/config/roles.ts): what the sets hold and the rule a
 *  member is in by — grouping, measured share, direction, the sets and gene sets compared, and for
 *  terms the enrichment test, term set and FDR — decide every overlap counted: analysis. The view,
 *  column order and cap, and the palette are look. */
import type { SetCompareConfig } from '../../graph/config/enrich'
import type { SettingRoles } from '../../graph/config/roles'

export const setCompareRoles: SettingRoles<SetCompareConfig> = {
  elements: 'analysis',
  groupBy: 'analysis',
  minShare: 'analysis',
  direction: 'analysis',
  sets: 'analysis',
  geneSets: 'analysis',
  method: 'analysis',
  source: 'analysis',
  termFdr: 'analysis',
  view: 'look',
  order: 'look',
  maxIntersections: 'look',
  capEnabled: 'look',
  categorical: 'look',
  quick: 'look'
}
