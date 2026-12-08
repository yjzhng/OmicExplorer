/** Enrichment map's settings by role (graph/config/roles.ts): the test, the term sets, the FDR a
 *  term is mapped below (an older map's `terms: 'significant'` is FDR 0.05) and the term modules
 *  are analysis. Max terms only caps what's drawn (modules are over every tested term), so it's
 *  look, with the direction, layout, overlap and palettes. */
import type { EnrichMapConfig } from '../../graph/config/enrich'
import type { SettingRoles } from '../../graph/config/roles'

export const enrichMapRoles: SettingRoles<EnrichMapConfig> = {
  method: 'analysis',
  source: 'analysis',
  sources: 'analysis',
  style: 'look',
  terms: 'analysis',
  termFdr: 'analysis',
  topTerms: 'look',
  direction: 'look',
  modules: 'analysis',
  overlap: 'look',
  categorical: 'look',
  moduleCategorical: 'look',
  quick: 'look'
}
