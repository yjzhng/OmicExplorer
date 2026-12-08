/** Enrichment's settings by role (graph/config/roles.ts): the test, the term set, the FDR a term
 *  is called below and the term modules (a clustering of every tested term) are analysis. Max
 *  terms only caps what's drawn; it, the style, order, module display and palettes are look. */
import type { EnrichConfig } from '../../graph/config/enrich'
import type { SettingRoles } from '../../graph/config/roles'

export const enrichRoles: SettingRoles<EnrichConfig> = {
  fcPalette: 'look',
  effectColors: 'look',
  method: 'analysis',
  source: 'analysis',
  style: 'look',
  topTerms: 'look',
  termFdr: 'analysis',
  termOrder: 'look',
  modules: 'analysis',
  show: 'look',
  categorical: 'look',
  moduleCategorical: 'look',
  quick: 'look',
  axes: 'look'
}
