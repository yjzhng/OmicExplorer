/** Pathway map's settings by role (graph/config/roles.ts): the pathway source (KEGG or Reactome)
 *  decides whose enrichment picks the maps — analysis. The map shown, its layout, the process lit
 *  and the palette pick what's drawn — look. */
import type { PathwayMapConfig } from '../../graph/config/enrich'
import type { SettingRoles } from '../../graph/config/roles'

export const pathwayMapRoles: SettingRoles<PathwayMapConfig> = {
  fcPalette: 'look',
  map: 'look',
  layout: 'look',
  source: 'analysis',
  process: 'look',
  quick: 'look'
}
